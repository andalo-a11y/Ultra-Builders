// Rehearsal: clients and subs add photos and files (owner decisions 2026-12-07; plan docs/adr/plan-photos-copy.md; 0020).
// A client adds a photo to a shared punch item, adds site photos and sends a Word file to the office with a note; the
// sub doesn't see the client's photo; the office sees all three under "From clients & subs", adds the punch photo to
// the item (now the sub sees it) and the site photo to Site Photos (now the client's Site Photos show it), marks the
// rest handled; staff add photos to Site Photos from the website; photos lose their GPS/camera data.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/", FX = DIR + "/fixtures-up/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge", CO = "11111111-1111-1111-1111-111111111111";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, REF);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  return p;
}
const blob = async (p, id) => (await p.request.get(`${BASE}/_blob/${id}?p=${P}`, { maxRedirects: 0 })).status();
const okStatus = (s) => s === 200 || s === 302;
function fixtures() {
  fs.mkdirSync(FX, { recursive: true });
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
for n, c in (("punch.jpg", (200, 80, 40)), ("site.jpg", (40, 120, 200)), ("staff.jpg", (60, 160, 60))):
    im = Image.new("RGB", (1600, 1200), c); ex = Image.Exif(); ex[0x010F] = "TestCam"
    ex[0x8825] = {1: "N", 2: (37.0, 56.0, 0.0), 3: "W", 4: (107.0, 48.0, 0.0)}
    im.save(${JSON.stringify(FX)} + n, exif=ex)
import zipfile; z = zipfile.ZipFile(${JSON.stringify(FX + "invoice.docx")}, "w"); z.writestr("word/document.xml", "<w/>"); z.close()`]);
  fs.writeFileSync(FX + "plan.pdf", "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  fs.writeFileSync(FX + "bad.html", "<script>alert(1)</script>");
}
const clean = () => {
  sql(`delete from view_shares where project_id = '${P}' and page like 'hub-%'`);
  sql(`delete from hub_item_tags where project_id = '${P}' and page = 'hub-punch' and doc_id = 'p1'`);
  sql(`delete from hub_docs where company_id = '${CO}' and (parent = 'projects/${REF}/guestphotos' or path like 'projects/${REF}/photos/web_%')`);
  sql(`update hub_docs set data = data - 'attachments' where company_id = '${CO}' and path = 'projects/${REF}/punch/p1'`);
};
const share = (page, audience, fields, pick) => sql(`insert into view_shares (company_id, project_id, page, name, audience, people, fields, filters, pick, created_by, updated_by)
  select '${CO}', '${P}', '${page}', 'Upload test ${page} ${audience}', '${audience}', '{}', '{${fields}}', '[]', '{${pick || ""}}', u.id, u.id from auth.users u where u.email = 'owner@rehearsal.test'`);
const guestDocs = () => JSON.parse(sql(`select coalesce(json_agg(data || jsonb_build_object('id', doc_id) order by data->>'at'), '[]') from hub_docs where company_id = '${CO}' and parent = 'projects/${REF}/guestphotos'`) || "[]");

(async () => {
  fixtures();
  const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`), oldName = sql(`select name from projects where id = '${P}'`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  clean();
  share("hub-punch", "clients", "status,photos", "p1");
  share("hub-punch", "subs", "status,photos", "p1");
  share("hub-photos", "clients", "photos,building", null);
  // share builder v2 (0022): a sub only gets punch items linked to its own company, even when picked
  sql(`insert into hub_item_tags (company_id, project_id, page, doc_id, shared_with, sub_org) values ('${CO}', '${P}', 'hub-punch', 'p1', 'subs', 'Sam''s Electric')
       on conflict (project_id, page, doc_id) do update set shared_with = 'subs', sub_org = 'Sam''s Electric'`);

  const b = await chromium.launch();
  const c = await login(b, "client");

  // ---- client: a photo on a shared punch item ----
  await c.goto(BASE + `/projects/${P}/shared/hub-punch`); await sleep(1200);
  const row = c.locator("article.shared-row", { hasText: "Touch up paint" });
  check("A shared punch item has an add-photos button for the client", await row.locator(".guest-up button", { hasText: "Add photos or files" }).count() === 1);
  await row.locator(".guest-up input[type=file]").setInputFiles([FX + "punch.jpg"]);
  await c.locator(".guest-up-list .ok").first().waitFor({ timeout: 20000 }).catch(() => {});
  check("…the photo uploads and says Sent", await row.locator(".guest-up-list .ok").count() === 1, await row.locator(".guest-up-list").textContent().catch(() => ""));
  await sleep(1500); await c.reload(); await sleep(1200);
  const row2 = c.locator("article.shared-row", { hasText: "Touch up paint" });
  check("…and shows under “Your photos & files”", await row2.locator(".guest-mine .shared-photo img").count() === 1);
  await row2.locator(".guest-up input[type=file]").setInputFiles([FX + "bad.html"]); await sleep(1500);
  check("An HTML file is refused", await row2.locator(".guest-up-list li.err").count() === 1, await row2.locator(".guest-up-list").textContent().catch(() => ""));
  await c.screenshot({ path: SH + "up-client-punch.png" });

  let g = guestDocs();
  const gp = g.find((x) => x.section === "hub-punch");
  check("The office gets a record: punch item p1, new, from the client", !!gp && gp.item === "p1" && gp.status === "new" && gp.role === "client", JSON.stringify(gp || {}).slice(0, 200));
  const punchFile = gp && gp.file.id;
  check("…the file is not a money file and is stored", !!punchFile && sql(`select (not money and stored)::text from hub_files where id = '${punchFile}'`) === "true");
  const raw = punchFile ? await c.request.get(`${BASE}/_blob/${punchFile}?p=${P}`) : null;
  const body = raw ? await raw.body() : Buffer.alloc(0);
  check("The stored photo has no GPS/camera data", !!raw && raw.ok() && body.length > 1000 && !body.includes(Buffer.from("TestCam")) && !body.includes(Buffer.from("GPS")), `${raw && raw.status()} ${body.length}`);

  // ---- the sub doesn't see it (yet) ----
  const s = await login(b, "sub");
  check("The sub can't open the client's photo", punchFile && await blob(s, punchFile) === 404);
  await s.goto(BASE + `/projects/${P}/shared/hub-punch`); await sleep(1200);
  check("…and the sub's punch item doesn't show it", await s.locator("article.shared-row", { hasText: "Touch up paint" }).locator("img").count() === 0);

  // ---- client: Site Photos ----
  await c.goto(BASE + `/projects/${P}/shared/hub-photos`); await sleep(1200);
  check("Site Photos has “Add photos” for the client", await c.locator(".guest-up button", { hasText: "Add photos" }).count() === 1);
  await c.locator(".guest-up input[type=file]").first().setInputFiles([FX + "plan.pdf"]); await sleep(1500);
  check("…a PDF is refused there (photos only)", await c.locator(".guest-up-list li.err").count() === 1);
  await c.locator(".guest-up input[type=file]").first().setInputFiles([FX + "site.jpg"]);
  await c.locator(".guest-up-list .ok").first().waitFor({ timeout: 20000 }).catch(() => {});
  await sleep(1200); await c.reload(); await sleep(1200);
  check("…the photo shows under “Photos you sent”", await c.locator(".guest-mine .shared-photo img").count() === 1);

  // ---- client: send a file to the office ----
  check("The client has a “Send files to us” tab", await c.locator(".tabs a", { hasText: "Send files to us" }).count() === 1);
  await c.locator(".tabs a", { hasText: "Send files to us" }).click(); await c.waitForURL(/\/send$/); await sleep(800);
  await c.locator(".guest-up input[type=file]").setInputFiles([FX + "invoice.docx"]); await sleep(300);
  await c.locator(".guest-up textarea").fill("Invoice for the December tile work");
  await c.getByRole("button", { name: "Send to the office" }).click();
  await c.locator(".guest-up-list .ok").first().waitFor({ timeout: 20000 }).catch(() => {});
  await sleep(1200); await c.reload(); await sleep(1000);
  check("…it's listed under “What you’ve sent” with the note", await c.getByText("Invoice for the December tile work").count() === 1 && await c.getByText("invoice.docx").count() >= 1);
  await c.screenshot({ path: SH + "up-client-send.png", fullPage: true });
  check("No page errors (client)", c.errs.length === 0, c.errs.join(" | "));

  // ---- office: From clients & subs ----
  const o = await login(b, "owner");
  await o.goto(BASE + "/hub#guests"); await sleep(2500);
  check("The Hub has a “From clients & subs” tab with 3 new", (await o.locator("#c-gst").textContent().catch(() => "")) === "3", await o.locator("#c-gst").textContent().catch(() => "none"));
  await o.locator('.side-btn[data-tab="guests"]').click(); await sleep(1000);
  check("…listing all three", await o.locator("#v-guests article.gst").count() === 3);
  check("…with the client's note", await o.locator("#v-guests .gst-note", { hasText: "December tile work" }).count() === 1);
  await o.screenshot({ path: SH + "up-office-inbox.png" });
  g = guestDocs();
  const gs = g.find((x) => x.section === "hub-photos"), go = g.find((x) => x.section === "office");
  await o.locator(`#v-guests [data-gst-item="${gp.id}"]`).click(); await sleep(2500);
  const att = JSON.parse(sql(`select coalesce(data->'attachments', '[]') from hub_docs where path = 'projects/${REF}/punch/p1'`) || "[]");
  check("“Add to this punch item” puts the photo on the item", att.some((a) => a.id === punchFile));
  check("…and marks it handled", guestDocs().find((x) => x.id === gp.id).status === "done");
  check("Now the sub can open it", okStatus(await blob(s, punchFile)));
  await s.reload(); await sleep(1200);
  check("…and sees it on the shared punch item", await s.locator("article.shared-row", { hasText: "Touch up paint" }).locator(".shared-photo img").count() >= 1);

  await o.locator(`#v-guests [data-gst-photos="${gs.id}"]`).click(); await sleep(2500);
  const day = "web_" + gs.at.slice(0, 10).replace(/-/g, "");
  const th = JSON.parse(sql(`select coalesce(data->'thumbs', '[]') from hub_docs where path = 'projects/${REF}/photos/${day}'`) || "[]");
  check("“Add to Site Photos” makes a photo day with it", th.some((t) => t.f === "/_blob/" + gs.file.id), day);
  await c.goto(BASE + `/projects/${P}/shared/hub-photos`); await sleep(1200);
  check("…which the client's Site Photos share shows", await c.locator("article.shared-row .shared-photo img").count() >= 1);

  await o.locator(`#v-guests [data-gst-done="${go.id}"]`).click(); await sleep(1500);
  check("“Mark handled” on the office file", guestDocs().find((x) => x.id === go.id).status === "done");
  check("No new ones left", (await o.locator("#c-gst").textContent()) === "0");
  const docx = await o.request.get(`${BASE}/_blob/${go.file.id}`, { maxRedirects: 0 });
  check("The office opens the Word file (downloads with its name)", docx.status() === 302 && /download=invoice\.docx/.test(docx.headers().location || ""), docx.headers().location);

  // ---- staff: Add photos on Site Photos ----
  await o.locator('.side-btn[data-tab="photos"]').click(); await sleep(1200);
  check("Site Photos has “+ Add photos” for staff", await o.locator("#v-photos [data-ph-webadd]").count() === 1);
  const today = sql(`select to_char(now(), 'YYYYMMDD')`);
  const chooser = o.waitForEvent("filechooser");
  await o.locator("#v-photos [data-ph-webadd]").click();
  await (await chooser).setFiles([FX + "staff.jpg"]); await sleep(4000);
  const wd = JSON.parse(sql(`select coalesce(data, '{}') from hub_docs where path = 'projects/${REF}/photos/web_${today}'`) || "{}");
  check("…the photo lands in today's photo day (source web)", wd.source === "web" && (wd.thumbs || []).length >= 1, JSON.stringify(wd).slice(0, 200));
  check("…and shows on the Site Photos tab", await o.locator("#v-photos .pht img").count() >= 1);
  const stf = (wd.thumbs || []).map((t) => t.f.slice(7)).find((id) => id !== (gs && gs.file.id));
  check("…as an ordinary (non-money) file", !!stf && sql(`select (not money)::text from hub_files where id = '${stf}'`) === "true");
  check("No page errors (owner)", o.errs.length === 0, o.errs.join(" | "));

  // ---- field staff see the inbox and can open the files ----
  const f = await login(b, "field");
  await f.goto(BASE + "/hub#guests"); await sleep(2500);
  await f.locator('.side-btn[data-tab="guests"]').click().catch(() => {}); await sleep(800);
  check("Field staff see “From clients & subs” (all handled: “All Caught Up”)", await f.locator("#v-guests h3", { hasText: "All Caught Up" }).count() === 1);
  await f.locator('#v-guests [data-gst-show="all"]').click(); await sleep(300);
  check("…and the three under “All”", await f.locator("#v-guests article.gst").count() === 3);
  check("…and can open the client's photo", okStatus((await f.request.get(`${BASE}/_blob/${gs.file.id}`, { maxRedirects: 0 })).status()));

  // ---- phone ----
  const ph = await login(b, "client", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.goto(BASE + `/projects/${P}/send`); await sleep(1200);
  check("Phone: the send page fits the screen", await ph.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await ph.screenshot({ path: SH + "up-phone-send.png" });

  clean();
  if (oldRef !== REF) sql(`update projects set hub_ref = ${oldRef ? `'${oldRef}'` : "null"} where id = '${P}'`);
  sql(`update projects set name = '${oldName.replace(/'/g, "''")}' where id = '${P}'`);  // linking to the Hub renames it
  await b.close();
  const bad = res.filter((x) => !x).length;
  console.log(bad ? `${bad} of ${res.length} FAILED` : `ALL ${res.length} UPLOAD CHECKS PASSED`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
