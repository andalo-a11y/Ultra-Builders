// Rehearsal: share builder part 2 (owner OK 2026-12-07; plan docs/adr/plan-hub-main.md §2b; migration 0019).
// The owner shares site photos with the client; the client sees the photos on our site (never the Dropbox links) and
// can open them; documents go out without change orders, and contracts only when hand-picked; a sub who wasn't given
// them can't open the files; unpublishing closes the files right away.
const { chromium } = require("playwright");
const { execFileSync } = require("child_process");
const BASE = "http://localhost:3000", DIR = process.env.REHEARSAL_DIR || __dirname, SH = DIR + "/shots/";
const DB = process.env.REHEARSAL_DB || "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
const sql = (q) => execFileSync("psql", [DB, "-Atc", q]).toString().trim();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)); const res = [];
const check = (n, ok, d = "") => { res.push(ok); console.log((ok ? "PASS " : "FAIL ") + n + (d ? " — " + d : "")); };
const P = "33333333-3333-3333-3333-333333333333", REF = "103-granite-ridge", CO = "11111111-1111-1111-1111-111111111111";
const DBX = "https://www.dropbox.com/home/Jobsite%20Progress%20Photos%20Hub/secret-folder";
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
const clean = () => {
  sql(`delete from view_shares where project_id = '${P}' and page like 'hub-%'`);
  sql(`delete from hub_docs where company_id = '${CO}' and doc_id like 'tsf_%'`);
};

(async () => {
  const oldRef = sql(`select coalesce(hub_ref, '') from projects where id = '${P}'`), oldName = sql(`select name from projects where id = '${P}'`);
  sql(`delete from projects where hub_ref = '${REF}' and id <> '${P}'`);
  sql(`update projects set hub_ref = '${REF}' where id = '${P}'`);
  clean();
  // four stored, non-money files that really are in storage
  const F = sql(`select f.id from hub_files f join storage.objects o on o.bucket_id = 'hub-files' and o.name = f.company_id || '/' || f.id
                 where f.company_id = '${CO}' and f.stored and not f.money and f.content_type in ('image/jpeg', 'image/png', 'image/webp')
                   and not exists (select 1 from project_guests g where g.user_id = f.created_by) order by f.id limit 4`).split("\n");
  if (F.length < 4) { console.log("FAIL setup — need 4 stored image files in the rehearsal copy, found " + F.length); process.exit(1); }
  const [PH, PLAN, COF, CONTRACT] = F;
  const att = (id, name) => `{"id":"${id}","name":"${name}","contentType":"image/png","url":"/_blob/${id}"}`;
  sql(`insert into hub_docs (company_id, path, parent, doc_id, data, money) values
    ('${CO}','projects/${REF}/photos/tsf_day','projects/${REF}/photos','tsf_day','{"date":"2026-12-03","building":"Main house","count":57,"folderUrl":"${DBX}","jobUrl":"${DBX}","thumbs":[{"f":"/_blob/${PH}","name":"IMG_0101.jpg","url":"${DBX}/IMG_0101.jpg"}]}', false),
    ('${CO}','projects/${REF}/documents/tsf_plan','projects/${REF}/documents','tsf_plan','{"title":"Architectural set","type":"plans","discipline":"Architectural","status":"current","rev":"C","date":"2026-11-20","attachments":[${att(PLAN, "A-set.png")}]}', false),
    ('${CO}','projects/${REF}/documents/tsf_co','projects/${REF}/documents','tsf_co','{"title":"CO 7 kitchen window","type":"co","coAmount":4321,"status":"review","attachments":[${att(COF, "co7.png")}]}', false),
    ('${CO}','projects/${REF}/documents/tsf_contract','projects/${REF}/documents','tsf_contract','{"title":"Owner contract","type":"contract","discipline":"Loan / Legal","status":"current","attachments":[${att(CONTRACT, "contract.png")}]}', false)`);

  const b = await chromium.launch();
  const o = await login(b, "owner");
  const c = await login(b, "client");
  const s = await login(b, "sub");
  check("Before sharing: the client can't open the site photo", await blob(c, PH) === 404);

  // owner: share site photos with the client & architect
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1200);
  await o.getByRole("button", { name: "+ New share" }).click(); await sleep(300);
  await o.locator(".chip-choice", { hasText: "Client & architect" }).click();
  await o.locator(".chip-choice", { hasText: "Site photos" }).click();
  check("Builder says Dropbox links are never shared", await o.getByText(/Dropbox links are never shared/).count() === 1);
  await o.getByRole("button", { name: "Preview as them" }).click(); await sleep(1500);
  check("Preview shows the photo day with its photo", await o.locator(".share-preview .shared-photo img").count() >= 1);
  await o.getByPlaceholder(/for the owners/).fill("Site photos for the owners");
  await o.getByRole("button", { name: "Publish" }).click();
  await o.locator(".share-card", { hasText: "Site photos for the owners" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("Photos share published", await o.locator(".share-card", { hasText: "Site photos for the owners" }).count() === 1);

  // owner: documents, everything → the change order and the contract stay out of the preview
  await o.getByRole("button", { name: "+ New share" }).click(); await sleep(300);
  await o.locator(".chip-choice", { hasText: "Client & architect" }).click();
  await o.locator(".chip-choice", { hasText: "Plans & documents" }).click();
  await o.getByRole("button", { name: "Preview as them" }).click(); await sleep(1500);
  const dp = await o.locator(".share-preview").innerText();
  check("Documents preview: the plan set, no change order, no contract", dp.includes("Architectural set") && !dp.includes("CO 7") && !dp.includes("Owner contract"), dp.slice(0, 200));
  await o.locator(".chip-choice", { hasText: "Pick items" }).click(); await sleep(300);
  const pickText = await o.locator(".share-pick").innerText();
  check("Pick list: no change orders; the contract is marked 'only if picked'", !pickText.includes("CO 7") && /Owner contract.*only if picked/.test(pickText));
  await o.locator(".share-pick label", { hasText: "Owner contract" }).locator("input").check();
  await o.getByPlaceholder(/for the owners/).fill("Contract");
  await o.getByRole("button", { name: "Publish" }).click();
  await o.locator(".share-card", { hasText: "Contract" }).waitFor({ timeout: 10000 }).catch(() => {});
  check("No page errors (owner)", !o.errs.length, o.errs.join(" | ").slice(0, 300));

  // client: photos tab, thumbnails load from our site, no Dropbox links, viewer opens
  await c.goto(BASE + `/projects/${P}`); await sleep(1200);
  check("Client: Site photos and Plans & documents tabs", await c.locator(".tabs a", { hasText: "Site photos" }).count() === 1 && await c.locator(".tabs a", { hasText: "Plans & documents" }).count() === 1);
  await c.goto(BASE + `/projects/${P}/shared/hub-photos`); await sleep(2500);
  const html = await c.content();
  check("Client: no Dropbox links anywhere on the page", !/dropbox/i.test(html));
  check("Client: the photo loads from our site", await c.locator(".shared-photo img").first().evaluate((i) => i.complete && i.naturalWidth > 0).catch(() => false));
  await c.locator(".shared-photo").first().click(); await sleep(500);
  check("Client: tapping a photo opens the viewer", await c.locator(".shared-lb img").isVisible().catch(() => false));
  await c.screenshot({ path: SH + "share-client-photos.png" });
  await c.keyboard.press("Escape"); await sleep(200);
  check("Client: Esc closes the viewer", await c.locator(".shared-lb").count() === 0);
  check("Client: the photo file opens (1-hour link)", await blob(c, PH) === 302);
  check("Client: the hand-picked contract opens", await blob(c, CONTRACT) === 302);
  check("Client: the change-order file doesn't", await blob(c, COF) === 404);
  check("Client: the unpicked plan set doesn't", await blob(c, PLAN) === 404);
  await c.goto(BASE + `/projects/${P}/shared/hub-documents`); await sleep(1500);
  const cd = await c.locator(".page").innerText();
  check("Client: documents page shows the contract and nothing else", cd.includes("Owner contract") && !cd.includes("CO 7") && !cd.includes("Architectural set") && !cd.includes("4321"));
  check("No page errors (client)", !c.errs.length, c.errs.join(" | ").slice(0, 300));

  // sub: nothing shared with subs → no tabs, no files
  await s.goto(BASE + `/projects/${P}`); await sleep(1200);
  check("Sub: no photo or document tabs", await s.locator(".tabs a", { hasText: "Site photos" }).count() === 0 && await s.locator(".tabs a", { hasText: "Plans & documents" }).count() === 0);
  check("Sub: can't open the photo or the contract", await blob(s, PH) === 404 && await blob(s, CONTRACT) === 404);

  // unpublish photos → the file closes right away
  await o.goto(BASE + `/projects/${P}/share`); await sleep(1000);
  const card = o.locator(".share-card", { hasText: "Site photos for the owners" });
  await card.getByRole("button", { name: "Unpublish" }).click(); await card.getByRole("button", { name: /Press again/ }).click(); await sleep(1500);
  check("Unpublish: the client can't open the photo any more", await blob(c, PH) === 404);

  // phone: photo grid fits
  await sql(`select 1`);
  const ph = await login(b, "client", { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await ph.goto(BASE + `/projects/${P}/shared/hub-documents`); await sleep(1500);
  check("Phone: documents fit the screen", (await ph.evaluate(() => document.documentElement.scrollWidth - innerWidth)) <= 1);

  clean();
  sql(`update projects set hub_ref = ${oldRef ? `'${oldRef}'` : "null"} where id = '${P}'`);
  sql(`update projects set name = '${oldName.replace(/'/g, "''")}' where id = '${P}'`);  // linking to the Hub renames it
  await b.close();
  const n = res.filter(Boolean).length; console.log(`\n${n}/${res.length} passed`); process.exit(n === res.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
