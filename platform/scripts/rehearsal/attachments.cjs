// Rehearsal: attachments on every Hub form (owner request 2026-12-07; plan docs/adr/plan-photos-copy.md; 0020).
// Schedule phases, change orders and RFIs get an Attachments box; photos lose GPS/camera data before they leave the
// device; Office/CAD files are accepted and download with their own name; HTML is refused; the office's files on
// non-money records open for field staff, files on money records don't; Cancel doesn't change the record.
require("./media-guard.cjs");   // broken pictures / file links fail the suite
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const fs = require("fs");
const BASE = process.env.REHEARSAL_BASE || "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/", FX = DIR + "/fixtures-att/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const PROJ = "103-granite-ridge";
async function login(b, who, opts = {}) {
  const c = await b.newContext({ viewport: { width: 1300, height: 900 }, acceptDownloads: true, ...opts });
  await c.addInitScript((p) => { try { localStorage.setItem("ubp-project", p); } catch (e) {} }, PROJ);
  const p = await c.newPage(); p.errs = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  await p.goto(BASE + "/login"); await p.fill("input[type=email]", who + "@rehearsal.test"); await p.fill('input[autocomplete="current-password"]', "Rehearsal-Pass-2026");
  await Promise.all([p.waitForURL(/home|my-work|hub|projects/), p.click("form button.btn.primary")]);
  // staff land in the Project Hub since 2026-12-09; start from Home so a following "/hub#<tab>" is a fresh load
  if (/\/hub/.test(p.url())) { await p.goto(BASE + "/projects"); await sleep(300); }
  return p;
}
// test files: a photo carrying GPS + camera data, a PDF, a Word file, a CAD drawing, and an HTML page (must be refused)
function fixtures() {
  fs.mkdirSync(FX, { recursive: true });
  execFileSync("python3", ["-I", "-c", `
from PIL import Image
im = Image.new("RGB", (3000, 2000), (180, 120, 60)); ex = Image.Exif(); ex[0x010F] = "TestCam"
ex[0x8825] = {1: "N", 2: (37.0, 56.0, 0.0), 3: "W", 4: (107.0, 48.0, 0.0)}
im.save(${JSON.stringify(FX + "site.jpg")}, exif=ex)
import zipfile; z = zipfile.ZipFile(${JSON.stringify(FX + "spec.docx")}, "w"); z.writestr("word/document.xml", "<w/>"); z.close()`]);
  fs.writeFileSync(FX + "plan.pdf", "%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n");
  fs.writeFileSync(FX + "detail.dwg", Buffer.concat([Buffer.from("AC1032"), Buffer.alloc(100)]));
  fs.writeFileSync(FX + "bad.html", "<script>alert(1)</script>");
}
const fileIds = (path) => JSON.parse(sql(`select coalesce(data->'attachments','[]') from hub_docs where path = '${path}'`) || "[]");
async function waitIdle(p) { for (let i = 0; i < 40; i++) { if (!(await p.locator(".ub-att .bar").count())) return; await sleep(250); } }

(async () => {
  fixtures();
  sql(`delete from hub_docs where path like 'projects/${PROJ}/phases/att_%' or (path like 'projects/${PROJ}/%' and data->>'name' ilike 'Attach test phase')`);
  const b = await chromium.launch();
  const o = await login(b, "owner");

  // ---- schedule phase ----
  await o.goto(BASE + "/hub#schedule"); await o.waitForSelector("#v-schedule:not([hidden])", { timeout: 15000 }).catch(() => {}); await sleep(1200);
  await o.locator("[data-ph-add]").first().click(); await sleep(400);
  check("A new phase has an Attachments box", await o.locator("#modal .ub-att").count() === 1);
  const accept = await o.locator("#modal .ub-att input[type=file]").getAttribute("accept");
  check("…that takes Office and CAD files", /\.docx/.test(accept) && /\.dwg/.test(accept) && /video\/mp4/.test(accept), accept);
  await o.fill("#ph-name", "Attach test phase");
  await o.locator("#modal .ub-att input[type=file]").setInputFiles([FX + "site.jpg", FX + "plan.pdf", FX + "spec.docx", FX + "detail.dwg"]);
  await sleep(300);
  const savingOff = await o.locator("#ph-save").isDisabled();
  await waitIdle(o); await sleep(300);
  check("Save waits while files are uploading", savingOff);
  check("Four files are listed", await o.locator("#modal .ub-att li").count() === 4, String(await o.locator("#modal .ub-att li").count()));
  check("The photo was renamed to .jpg and the drawing kept its name", await o.locator("#modal .ub-att li", { hasText: "site.jpg" }).count() === 1 && await o.locator("#modal .ub-att li", { hasText: "detail.dwg" }).count() === 1);
  await o.locator("#modal .ub-att input[type=file]").setInputFiles([FX + "bad.html"]); await sleep(800);
  check("An HTML file is refused", await o.locator("#modal .ub-att li").count() === 4 && /can’t be uploaded|supported/.test(await o.locator("#toast").textContent().catch(() => "")), await o.locator("#toast").textContent().catch(() => ""));
  await o.screenshot({ path: SH + "att-phase.png" });
  await o.locator("#ph-save").click(); await sleep(1500);
  if (await o.locator("#ph-err:not([hidden])").count()) console.log("phase save error:", await o.locator("#ph-err").textContent());
  const php = sql(`select path from hub_docs where path like 'projects/${PROJ}/phases/%' and data->>'name' ilike 'Attach test phase'`);
  const atts = fileIds(php);
  check("The phase is saved with its 4 attachments", atts.length === 4, JSON.stringify(atts.map((a) => a.name)));
  const ids = Object.fromEntries(atts.map((a) => [a.name, a.id]));
  check("Office's files on a schedule phase are not money files", sql(`select count(*) from hub_files where id in (${atts.map((a) => `'${a.id}'`).join(",")}) and not money`) === "4");
  check("Types recorded: JPEG, PDF, Word, DWG", sql(`select string_agg(content_type, ',' order by content_type) from hub_files where id in (${atts.map((a) => `'${a.id}'`).join(",")})`) === "application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/vnd.dwg");

  // the stored photo has no GPS or camera data and was shrunk to at most 4000 px
  const jpg = await o.request.get(BASE + "/_blob/" + ids["site.jpg"]);
  const body = await jpg.body();
  check("The stored photo has no GPS/camera data", jpg.ok() && !body.includes(Buffer.from("TestCam")) && !body.includes(Buffer.from("GPS")), `${jpg.status()} ${body.length}`);
  const docx = await o.request.get(BASE + "/_blob/" + ids["spec.docx"], { maxRedirects: 0 });
  check("A Word file downloads with its own name", docx.status() === 302 && /download=spec\.docx/.test(docx.headers().location || ""), docx.headers().location);
  const pdf = await o.request.get(BASE + "/_blob/" + ids["plan.pdf"], { maxRedirects: 0 });
  check("A PDF still opens in the browser", pdf.status() === 302 && !/download=/.test(pdf.headers().location || ""));

  // reopen: listed; remove one and cancel → record unchanged
  await o.locator(`[data-ph-open="${php.split("/").pop()}"]`).first().click(); await sleep(500);
  check("Reopening shows the 4 files", await o.locator("#modal .ub-att li").count() === 4);
  await o.locator("#modal .ub-att [data-att-rm]").first().click(); await sleep(200);
  check("Remove takes it off the list", await o.locator("#modal .ub-att li").count() === 3);
  await o.locator("#m-x").click(); await sleep(500);
  check("Cancel leaves the record as it was", fileIds(php).length === 4);

  // ---- change order (money) ----
  await o.locator('.side-btn[data-tab="changes"]').click(); await sleep(1200);
  await o.locator("[data-add-co]").first().click(); await sleep(400);
  check("A change order has an Attachments box", await o.locator("#modal .ub-att").count() === 1);
  await o.fill("#co-desc", "Attach test CO");
  await o.locator("#modal .ub-att input[type=file]").setInputFiles([FX + "plan.pdf"]); await waitIdle(o); await sleep(300);
  await o.locator("#co-save").click(); await sleep(1500);
  const cop = sql(`select path from hub_docs where path like 'projects/${PROJ}/changeOrders/%' and data->>'description' ilike 'Attach test CO'`);
  const coAtt = fileIds(cop);
  check("The change order is saved with its file", coAtt.length === 1);
  check("…and that file is a money file", coAtt.length === 1 && sql(`select money from hub_files where id = '${coAtt[0].id}'`) === "t");

  // ---- RFI ----
  await o.locator('.side-btn[data-tab="rfis"]').click(); await sleep(1200);
  await o.locator("[data-rfi-add]").first().click(); await sleep(400);
  check("An RFI has an Attachments box", await o.locator("#modal .ub-att").count() === 1);
  await o.fill("#rf-subj", "Attach test RFI"); await o.fill("#rf-q", "See the marked-up drawing.");
  await o.locator("#modal .ub-att input[type=file]").setInputFiles([FX + "detail.dwg"]); await waitIdle(o); await sleep(300);
  await o.locator("#rf-save").click(); await sleep(1500);
  const rfp = sql(`select path from hub_docs where path like 'projects/${PROJ}/rfis/%' and data->>'subject' ilike 'Attach test RFI'`);
  check("The RFI is saved with the drawing", fileIds(rfp).length === 1 && fileIds(rfp)[0].name === "detail.dwg");

  // ---- the older upload spots take the new types ----
  await o.locator('.side-btn[data-tab="documents"]').click(); await sleep(1000);
  const hints = await o.evaluate(() => document.documentElement.innerHTML.includes("20 MB"));
  check("No form still says 20 MB", !hints);
  check("No page errors (owner)", o.errs.length === 0, o.errs.join(" | "));

  // ---- field staff: open the office's phase files, not the change order's ----
  const f = await login(b, "field");
  const fp = await f.request.get(BASE + "/_blob/" + ids["plan.pdf"], { maxRedirects: 0 });
  check("Field staff open the office's file on a schedule phase", fp.status() === 302, String(fp.status()));
  const fc = await f.request.get(BASE + "/_blob/" + coAtt[0].id, { maxRedirects: 0 });
  check("Field staff can't open the change order's file", fc.status() === 404, String(fc.status()));
  // ---- codex R4: the batch photo-link endpoint keeps /_blob's rules (src/app/api/hub/links) ----
  {
    const ORIGIN = new URL(BASE).origin, links = async (pg, ids, extra = {}) => {
      const r = await pg.request.post(BASE + "/api/hub/links", { data: { ids }, headers: { origin: ORIGIN, ...extra }, maxRedirects: 0 });
      let j = null; try { j = await r.json(); } catch (e) {}
      return { status: r.status(), links: (j && j.links) || {} };
    };
    const signed = (u) => /\/storage\/v1\/object\/sign\/hub-files\//.test(String(u || ""));
    const myCo = sql(`select company_id from hub_files where id = '${ids["plan.pdf"]}' limit 1`);
    // a file of ANOTHER company (made up here, removed below): never linked, whatever its id
    const otherCo = sql(`insert into companies (name) values ('R4 other co') returning id`).split("\n")[0], otherId = "e".repeat(32);
    sql(`insert into hub_files (company_id, id, name, content_type, size_bytes, money, stored) values ('${otherCo}', '${otherId}', 'other.pdf', 'application/pdf', 10, false, true)`);
    try {
      const ow = await links(o, [ids["plan.pdf"], coAtt[0].id, otherId]);
      check("Photo links: the owner gets a link for a phase file and a money file", ow.status === 200 && signed(ow.links[ids["plan.pdf"]]) && signed(ow.links[coAtt[0].id]), JSON.stringify(ow).slice(0, 160));
      check("Photo links: another company's file gets no link (owner)", ow.links[otherId] === "");
      const fl = await links(f, [ids["plan.pdf"], coAtt[0].id, otherId]);
      check("Photo links: field staff get the phase file", fl.status === 200 && signed(fl.links[ids["plan.pdf"]]));
      check("Photo links: field staff get NO link for the change order's (money) file", fl.links[coAtt[0].id] === "", String(fl.links[coAtt[0].id]).slice(0, 60));
      check("Photo links: field staff get no link for another company's file", fl.links[otherId] === "");
      const cross = await links(f, [ids["plan.pdf"]], { origin: "https://evil.example" });
      check("Photo links: another website can't ask (403)", cross.status === 403, String(cross.status));
      const bad = await links(f, ["not-an-id"]);
      check("Photo links: a malformed id is refused (400)", bad.status === 400, String(bad.status));
      const anon = await b.newContext(); const ar = await anon.request.post(BASE + "/api/hub/links", { data: { ids: [ids["plan.pdf"]] }, headers: { origin: ORIGIN }, maxRedirects: 0 });
      const at = await ar.text();
      check("Photo links: signed out gets no link (redirect to sign in / refused)", ar.status() >= 300 && !signed(at), `${ar.status()} ${at.slice(0, 60)}`);
      await anon.close();
      check("Photo links: the test's own company is the file's company", !!myCo && myCo !== otherCo);
    } finally { sql(`delete from companies where id = '${otherCo}'`); }
  }
  await f.goto(BASE + "/hub#rfis"); await sleep(1500);
  await f.locator("#v-rfis tr[data-rfi-open]", { hasText: "Attach test RFI" }).first().click(); await sleep(400);
  check("Field staff see the RFI's attachment", await f.locator("#modal .ub-att li", { hasText: "detail.dwg" }).count() === 1);

  // ---- phone ----
  const ph = await login(b, "owner", { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await ph.goto(BASE + "/hub#schedule"); await sleep(1500);
  await ph.locator(`[data-ph-open="${php.split("/").pop()}"]`).first().click(); await sleep(500);
  const fits = await ph.evaluate(() => { const a = document.querySelector("#modal .ub-att"); if (!a) return false; const r = a.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth + 1; });
  check("Phone: the Attachments box fits the screen", fits);
  await ph.screenshot({ path: SH + "att-phone.png" });

  sql(`delete from hub_docs where path in ('${php}', '${cop}', '${rfp}')`);
  await b.close();
  const bad = res.filter((x) => !x).length;
  console.log(bad ? `${bad} of ${res.length} FAILED` : `ALL ${res.length} ATTACHMENT CHECKS PASSED`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
