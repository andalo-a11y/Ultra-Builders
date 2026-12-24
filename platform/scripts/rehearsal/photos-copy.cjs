// Rehearsal: the Dropbox → site photo copy job (scripts/photos-copy.mjs; owner OK 2026-12-14; runbook
// docs/runbooks/photos-copy.md) end to end on the local rehearsal copy, with a stand-in Dropbox on 127.0.0.1
// (made-up photos carrying GPS). Never the real Dropbox: no key exists, and the script refuses a non-local stand-in.
//  - dry run: lists the mapped job folders, counts the photos and estimates storage; writes nothing;
//  - apply: every photo of a day folder becomes a viewing copy + preview in website storage (no GPS / camera data),
//    readable by field staff too (the photo record is not money); videos and the unmapped job are skipped; a second run
//    copies nothing; the Dropbox key is only ever the "proxy-injected" stand-in;
//  - Hub Photos tab (owner): every copied photo in the grid (previews ≤ 640 px), no "+N in Dropbox" tile, a videos tile
//    and "Open folder" to Dropbox; the viewer opens the full 2,400 px viewing copy on our site; the Overview strip's
//    "+N more" opens the viewer on our site;
//  - a photo removed from Dropbox → one "remove" review item, the photo stays;
//  - website photos → Dropbox day folder (add-only, no GPS), never twice, and never copied back onto the site.
//   . <work dir>/env.sh && node scripts/rehearsal/photos-copy.cjs
const { chromium, SH, PROJ, CO_ID, sql, lit, sleep, suite, login, openTab, tab, row, blob } = require("./hub-helpers.cjs");
const http = require("http");
const path = require("path");
const { spawn } = require("child_process");
const { createHash } = require("crypto");
const sharp = require("sharp");

const { check, done } = suite("photos-copy");
const REPO = path.resolve(__dirname, "../.."), ROOT = "/Jobsite Progress Photos Hub/";
const DAY = "ph_20261210", DAYPATH = `projects/${PROJ}/photos/${DAY}`, WEBDAY = `projects/${PROJ}/photos/web_20261211`;
const md5 = (s) => createHash("md5").update(s).digest("hex");

// ---------- the stand-in Dropbox ----------
const dbx = { entries: [], bytes: new Map(), auth: new Set(), uploads: [], n: 0, hosts: new Set() };
const hash = (b) => { const parts = []; for (let i = 0; i < b.length; i += 4194304) parts.push(createHash("sha256").update(b.subarray(i, i + 4194304)).digest()); return createHash("sha256").update(Buffer.concat(parts)).digest("hex"); };
function addFolder(rel) { const parts = rel.split("/"); for (let i = 1; i <= parts.length; i++) { const p = ROOT + parts.slice(0, i).join("/"); if (!dbx.entries.some((e) => e.path_display === p)) dbx.entries.push({ ".tag": "folder", name: parts[i - 1], path_display: p, id: "id:fold" + (++dbx.n) }); } }
function addFile(rel, buf) {
  addFolder(rel.split("/").slice(0, -1).join("/"));
  const e = { ".tag": "file", name: rel.split("/").pop(), path_display: ROOT + rel, id: "id:file" + (++dbx.n), size: buf.length, server_modified: "2026-12-10T17:00:00Z", content_hash: hash(buf) };
  dbx.entries.push(e); dbx.bytes.set(e.id, buf); return e;
}
const body = (req) => new Promise((ok) => { const c = []; req.on("data", (d) => c.push(d)); req.on("end", () => ok(Buffer.concat(c))); });
const server = http.createServer(async (req, res) => {
  dbx.auth.add(req.headers.authorization || ""); dbx.hosts.add(req.headers.host);
  const b = await body(req), arg = req.headers["dropbox-api-arg"] ? JSON.parse(req.headers["dropbox-api-arg"]) : null;
  const send = (code, o, type = "application/json") => { res.writeHead(code, { "content-type": type }); res.end(Buffer.isBuffer(o) ? o : JSON.stringify(o)); };
  const relOf = (p) => String(p).replace(/^ns:\d+\//, "");
  const find = (p) => dbx.entries.find((e) => e.path_display.toLowerCase() === (ROOT + relOf(p)).toLowerCase() || e.id === p);
  if (req.url === "/2/files/list_folder" || req.url === "/2/files/list_folder/continue") {
    const j = JSON.parse(b.toString() || "{}"), start = req.url.endsWith("continue") ? Number(j.cursor) : 0;
    const page = dbx.entries.slice(start, start + 5);   // small pages: the script must follow the cursor
    return send(200, { entries: page, cursor: String(start + 5), has_more: start + 5 < dbx.entries.length });
  }
  if (req.url === "/2/files/download") { const e = find(arg.path); return e ? send(200, dbx.bytes.get(e.id), "application/octet-stream") : send(409, { error_summary: "path/not_found/" }); }
  if (req.url === "/2/files/get_metadata") { const e = find(JSON.parse(b.toString()).path); return e ? send(200, e) : send(409, { error_summary: "path/not_found/" }); }
  if (req.url === "/2/files/upload") {
    dbx.uploads.push({ path: arg.path, mode: arg.mode, autorename: arg.autorename, bytes: b });
    if (arg.mode !== "add" || arg.autorename !== false) return send(400, { error_summary: "test: only add, no rename" });
    const have = find(arg.path);
    if (have) return have.content_hash === hash(b) ? send(200, have) : send(409, { error_summary: "path/conflict/file/.." });
    return send(200, addFile(relOf(arg.path), b));
  }
  send(404, { error_summary: "unknown" });
});
function runCopy(args) {
  const port = server.address().port;
  return new Promise((ok) => {
    const c = spawn(process.execPath, [path.join(REPO, "scripts/photos-copy.mjs"), ...args], { cwd: REPO, env: { ...process.env,
      SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, HUB_SYNC_TOKEN: process.env.REHEARSAL_SYNC_TOKEN,
      DROPBOX_API_URL: `http://127.0.0.1:${port}`, DROPBOX_CONTENT_URL: `http://127.0.0.1:${port}`, NO_PROXY: "127.0.0.1,localhost" } });
    let out = ""; c.stdout.on("data", (d) => (out += d)); c.stderr.on("data", (d) => (out += d));
    c.on("close", (code) => ok({ code, out }));
  });
}
const exifFree = async (b) => { const m = await sharp(b).metadata(); return !m.exif && !b.includes(Buffer.from("TestCam")); };
const gps = (w, h, color) => sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg()
  .withExif({ IFD0: { Make: "TestCam", Model: "X1" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 56/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "107/1 48/1 0/1" } }).toBuffer();
const filesOf = (ids) => sql(`select coalesce(string_agg(id || ':' || stored || ':' || money, ','), '') from hub_files where company_id = '${CO_ID}' and id in (${ids.map(lit).join(",")})`);
const objects = (ids) => Number(sql(`select count(*) from storage.objects where bucket_id = 'hub-files' and name in (${ids.map((i) => lit(CO_ID + "/" + i)).join(",")})`));

(async () => {
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  const colors = ["#7a9", "#a97", "#79a", "#9a7", "#a79", "#97a"], files = [];
  for (let i = 0; i < 6; i++) files.push(addFile(`103 Granite Ridge/December 2026/12 - 10 - 26/IMG_${1000 + i}.jpg`, await gps(3000, 2000, colors[i])));
  addFile("103 Granite Ridge/December 2026/12 - 10 - 26/walkthrough.MOV", Buffer.from("not a real video"));
  addFile("1145 Elk Run/December 2026/12 - 10 - 26/elk.jpg", await gps(800, 600, "#555"));
  addFile("0-INACTIVE PROJECTS/Old Job/December 2026/12 - 10 - 26/old.jpg", await gps(800, 600, "#666"));
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path in (${[DAYPATH, WEBDAY, `projects/${PROJ}/review/remove-dropbox-${DAY}`].map(lit).join(",")})`);
  const cid = CO_ID, vids = files.map((f) => md5(`photos-copy:${cid}:${f.id}`)), tids = vids.map((v) => md5(`${v}:thumb`));

  // ---- dry run ----
  const before = sql(`select count(*) || ':' || coalesce(max(synced_at)::text, '') from hub_files where company_id = '${CO_ID}'`);
  const dry = await runCopy([]);
  check("dry run: exits cleanly", dry.code === 0, dry.out.slice(-400));
  check("dry run: lists the mapped job folder and the skipped ones", /mapped job folder\(s\):.*103 Granite Ridge/.test(dry.out) && /skipped \(no app project or inactive\):.*1145 Elk Run/.test(dry.out) && /0-INACTIVE PROJECTS/.test(dry.out), dry.out.slice(0, 400));
  check("dry run: 6 photos not on the site yet, with a storage estimate", /photos not on the site yet 6 \(≈ [\d.]+ GB/.test(dry.out), dry.out);
  check("dry run: writes nothing", !row(DAYPATH) && sql(`select count(*) || ':' || coalesce(max(synced_at)::text, '') from hub_files where company_id = '${CO_ID}'`) === before);

  // ---- apply ----
  const ap = await runCopy(["--apply", "--max", "500"]);
  check("apply: exits cleanly", ap.code === 0, ap.out.slice(-600));
  const rec = row(DAYPATH);
  check("apply: the day record lists the 6 photos", rec && rec.thumbs.length === 6 && rec.thumbs.every((t, i) => t.f === `/_blob/${vids[i]}` && t.pv === tids[i] && t.id === files[i].id && t.copied), JSON.stringify(rec || {}).slice(0, 300));
  check("apply: day marked copied (nothing left, 1 video stays in Dropbox), count keeps the video", rec && rec.copy && rec.copy.left === 0 && rec.copy.videos === 1 && rec.count === 7 && rec.folder === ROOT + "103 Granite Ridge/December 2026/12 - 10 - 26");
  const fl = filesOf([...vids, ...tids]);
  check("apply: 12 files (viewing copy + preview) stored, readable by field staff (not money)", fl.split(",").length === 12 && fl.split(",").every((x) => x.endsWith(":true:false")), fl.slice(0, 200));
  check("apply: 12 objects in website storage", objects([...vids, ...tids]) === 12);
  check("apply: unmapped / inactive jobs and the video not copied", !/elk|old\.jpg|walkthrough/i.test(JSON.stringify(rec)) && /skipped: 1 — videos/.test(ap.out), ap.out.slice(-400));
  check("Dropbox was only ever called with the proxy's stand-in key", [...dbx.auth].every((a) => a === "Bearer proxy-injected") && [...dbx.hosts].every((h) => /^127\.0\.0\.1:/.test(h)), [...dbx.auth].join("|"));
  const again = await runCopy(["--apply"]);
  check("second run: nothing copied again", again.code === 0 && /photos not on the site yet 0 .*copied this run 0/.test(again.out) && row(DAYPATH).thumbs.length === 6, again.out.slice(0, 300));

  // ---- the Hub as the owner and as field staff ----
  const b = await chromium.launch();
  const p = await login(b, "owner");
  await openTab(p, "photos");
  const card = p.locator(`[data-key="ph-${DAY}"]`);
  await card.waitFor({ timeout: 10000 }).catch(() => {});
  await p.waitForFunction((k) => [...document.querySelectorAll(`[data-key="ph-${k}"] .phgrid img`)].every((i) => i.complete && i.naturalWidth > 0), DAY, { timeout: 15000 }).catch(() => {});
  const grid = await card.locator(".phgrid img").evaluateAll((im) => im.map((i) => ({ w: Math.max(i.naturalWidth, i.naturalHeight), src: i.getAttribute("src") })));
  check("Photos tab: every copied photo in the grid", grid.length === 6, JSON.stringify(grid).slice(0, 200));
  check("Photos tab: the grid shows the 640 px previews, not the full copies", grid.length === 6 && grid.every((g) => g.w > 0 && g.w <= 640), JSON.stringify(grid.map((g) => g.w)));
  check("Photos tab: no '+N in Dropbox' tile on the copied day", (await card.locator(".pht.more:not(.ub-vid)").count()) === 0);
  check("Photos tab: the video stays in Dropbox (videos tile to the day folder)", (await card.locator("a.ub-vid").getAttribute("href").catch(() => "")).startsWith("https://www.dropbox.com/home/"));
  check("Photos tab: 'Open folder' in Dropbox stays for staff", (await card.locator("a.ilink").getAttribute("href").catch(() => "")).startsWith("https://www.dropbox.com/home/"));
  await card.locator(".phgrid .pht").first().click(); await sleep(800);
  await p.waitForFunction(() => { const i = document.querySelector(".phlb-img img"); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 15000 }).catch(() => {});
  const lb = await p.evaluate(() => { const i = document.querySelector(".phlb-img img"); const f = document.querySelector("[data-ub-full]"); return { src: i && i.getAttribute("src"), w: i ? Math.max(i.naturalWidth, i.naturalHeight) : 0, full: f && f.getAttribute("href"), meta: (document.querySelector(".phlb-meta") || {}).textContent || "", orig: [...document.querySelectorAll(".phlb-meta a")].some((a) => /dropbox\.com\/preview/.test(a.href)) }; });
  check("viewer: opens the full viewing copy on our site (2,400 px)", lb.src === `/_blob/${vids[0]}` && lb.w === 2400, JSON.stringify(lb));
  check("viewer: 'Full size' opens our copy; the Dropbox original is one button further", lb.full === `/_blob/${vids[0]}` && lb.orig, JSON.stringify(lb));
  check("viewer: no '(N in the folder)' for a copied day", !/in the folder/.test(lb.meta), lb.meta);
  await p.keyboard.press("Escape"); await sleep(300);
  await p.screenshot({ path: SH + "photos-copy-tab.png", fullPage: false }).catch(() => {});
  // Overview: a 4-photo strip with "+2 more" that opens the viewer on our site
  await tab(p, "overview"); await sleep(800);   // (a hash-only goto doesn't switch the Hub's view: use the menu)
  const more = p.locator(`button.pht.more[data-ph-lb$="|${DAY}|4"]`).first();
  const moreText = await more.textContent().catch(() => "");
  check("Overview: '+2 more' instead of '+N in Dropbox'", /\+2/.test(moreText) && !(await p.locator(`.phbox a.pht.more[href*="12%20-%2010%20-%2026"]:not(.ub-vid)`).count()), moreText);
  if (moreText) { await more.click(); await sleep(800); }
  check("Overview: '+2 more' opens the 5th photo in the viewer", (await p.locator(".phlb-img img").getAttribute("src").catch(() => "")) === `/_blob/${vids[4]}`);
  // ---- photos must show every time (owner 2026-12-17; live: ~200 /_blob requests at once → 504 after 30 s) ----
  // a. fresh browser (no kept links): the grid gets its links in one request, not one /_blob request per picture
  // a grid photo counts as shown only if it is a REAL picture (R4-08): not the 1×1 placeholder (a data: URL), its source
  // is this photo's /_blob/ address or a signed storage link to it, and it decoded to more than 1 pixel wide
  const gridOk = (pg, ms = 20000) => pg.waitForFunction(([k, ids]) => { const im = [...document.querySelectorAll(`[data-key="ph-${k}"] .phgrid img`)];
    return im.length === 6 && im.every((i) => { const s = i.currentSrc || i.src || ""; return !/^data:/.test(s) && (/\/_blob\/[0-9a-f]{32}/.test(s) || /\/storage\/v1\/object\/sign\/hub-files\//.test(s)) && ids.some((id) => s.includes(id)) && i.complete && i.naturalWidth > 1; }); },
    [DAY, [...vids, ...tids]], { timeout: ms }).then(() => true, () => false);
  const watch = (pg) => { const r = { blob: 0, links: 0 }; pg.on("request", (q) => { const u = q.url(); if (/\/_blob\/[0-9a-f]{32}\?s=t/.test(u)) r.blob++; if (/\/api\/hub\/links$/.test(u)) r.links++; }); return r; };
  // The live first load reads ~130 lists at once and so carries no "#links" (src/app/api/hub/read); the rehearsal
  // company is small enough that it would. Take them out, as on the live site.
  const noLinks = (pg) => pg.route("**/api/hub/read*", async (r) => { const res = await r.fetch(); const j = await res.json().catch(() => null); if (j && !Array.isArray(j)) delete j["#links"]; await r.fulfill({ response: res, json: j }); });
  const p2 = await login(b, "owner"); const n2 = watch(p2);
  await p2.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
  await noLinks(p2);
  await openTab(p2, "photos");
  const ok2 = await gridOk(p2);
  check("fresh load: every grid photo shows", ok2);
  check("fresh load: no picture asked for one by one through /_blob (one links request instead)", n2.blob === 0 && n2.links >= 1, JSON.stringify(n2));
  // b. the links request fails: the pictures still show, through /_blob, a few at a time
  const p3 = await login(b, "owner"); const n3 = watch(p3);
  await p3.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
  await p3.route("**/api/hub/links", (r) => r.fulfill({ status: 500, body: "{}" }));
  await noLinks(p3);
  await openTab(p3, "photos");
  const ok3 = await gridOk(p3);
  check("links request failing: every grid photo still shows (through /_blob)", ok3, JSON.stringify(n3));
  // c. a kept link that no longer works (expired): the picture asks for a fresh one and shows
  const p4 = await login(b, "owner"), badId = tids[2];   // the 3rd grid preview's link answers 400 once (an expired link)
  require("./media-guard.cjs").expect(p4, new RegExp(badId));
  await p4.route(new RegExp(`/storage/v1/object/sign/hub-files/[^?]*${badId}`), (r) => { if (!p4.bad) { p4.bad = 1; return r.fulfill({ status: 400, body: "expired" }); } return r.continue(); });
  await p4.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
  await openTab(p4, "photos");
  check("a link that fails once: the photo asks again and shows", await gridOk(p4) && p4.bad === 1, String(p4.bad));
  // d. the links request misbehaves (R4-07): stalls, answers broken JSON or an unexpected shape, or the network drops.
  //    Every case must end with every photo shown (through /_blob), never stuck on the placeholder.
  const odd = [
    ["stalls (no answer)", (r) => { /* never answered: the 10 s limit must end it */ }],
    ["answers malformed JSON", (r) => r.fulfill({ status: 200, contentType: "application/json", body: "{\"links\": {not json" })],
    ["answers an unexpected shape", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ links: ["x", 1] }) })],
    ["network drops", (r) => r.abort("failed")],
  ];
  const pOdd = [];
  for (const [name, h] of odd) {
    const q = await login(b, "owner"); pOdd.push(q);
    await q.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
    await q.route("**/api/hub/links", h);
    await noLinks(q);
    await openTab(q, "photos");
    check(`links request ${name}: every grid photo still shows`, await gridOk(q, 30000));
  }
  // e. the check itself must fail when every real picture fails (a placeholder or broken image never counts as shown) …
  const p5 = await login(b, "owner"), media = /\/_blob\/[0-9a-f]{32}|\/storage\/v1\/object\/sign\/hub-files\//;
  require("./media-guard.cjs").expect(p5, /./);
  await p5.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
  await p5.route(media, (r) => r.fulfill({ status: 503, body: "down" }));
  await openTab(p5, "photos");
  check("self-check: with every picture failing, the photo check fails (no false pass on placeholders)", !(await gridOk(p5, 8000)));
  // … and once the pictures come back, every one loads (each failed once, then retried)
  const p6 = await login(b, "owner"), failedOnce = new Set();
  require("./media-guard.cjs").expect(p6, /./);
  await p6.evaluate(() => { Object.keys(localStorage).filter((k) => k.startsWith("ubh-lnk:")).forEach((k) => localStorage.removeItem(k)); });
  await p6.route(media, (r) => { const id = (/[0-9a-f]{32}/.exec(r.request().url()) || [""])[0]; if (!failedOnce.has(id)) { failedOnce.add(id); return r.fulfill({ status: 503, body: "down" }); } return r.continue(); });
  await openTab(p6, "photos");
  check("recovery: every picture failed once, then all 6 show", await gridOk(p6, 30000) && failedOnce.size >= 6, String(failedOnce.size));
  const all = [p2, p3, p4, ...pOdd, p5, p6];
  check("no page errors (photo loading)", !all.flatMap((x) => x.errs).length, all.flatMap((x) => x.errs).join(" | ").slice(0, 300));
  await Promise.all(all.map((x) => x.context().close()));
  const f = await login(b, "field");
  check("field staff: preview and full copy open", (await blob(f, vids[0] + "?s=t")) === 302 && (await blob(f, vids[0])) === 302);
  check("no page errors", !p.errs.length && !f.errs.length, [...p.errs, ...f.errs].join(" | ").slice(0, 300));
  await b.close();
  // the bytes behind the links: no GPS / camera data in either copy
  const signed = async (id) => { const r = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/authenticated/hub-files/${CO_ID}/${id}`, { headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "x-hub-sync-token": process.env.REHEARSAL_SYNC_TOKEN } }); return Buffer.from(await r.arrayBuffer()); };
  const [v0, t0] = [await signed(vids[0]), await signed(tids[0])];
  check("stored copies: no GPS / camera data (viewing copy and preview)", (await exifFree(v0)) && (await exifFree(t0)) && (await sharp(v0).metadata()).width === 2400 && (await sharp(t0).metadata()).width === 640);

  // ---- a photo removed from Dropbox ----
  dbx.entries = dbx.entries.filter((e) => e.id !== files[2].id);
  const rm = await runCopy(["--apply"]);
  const item = row(`projects/${PROJ}/review/remove-dropbox-${DAY}`);
  check("removed in Dropbox: one open 'remove' review item naming it, no automatic action", rm.code === 0 && item && item.kind === "remove" && item.status === "open" && !item.proposed && /IMG_1002/.test(JSON.stringify(item.facts)), rm.out.slice(-300));
  check("removed in Dropbox: the photo stays on the site", row(DAYPATH).thumbs.length === 6 && objects([vids[2], tids[2]]) === 2);

  // ---- website photos → Dropbox ----
  const webId = md5("photos-copy-rehearsal-web"), webJpg = await gps(1600, 1200, "#c84");
  sql(`insert into hub_files(company_id, id, name, content_type, size_bytes, money, stored) values ('${CO_ID}', '${webId}', 'phone.jpg', 'image/jpeg', ${webJpg.length}, false, false) on conflict do nothing`);
  const up = await fetch(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/hub-files/${CO_ID}/${webId}`, { method: "POST", headers: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY, "x-hub-sync-token": process.env.REHEARSAL_SYNC_TOKEN, "content-type": "image/jpeg", "x-upsert": "false" }, body: webJpg });
  sql(`update hub_files set stored = true where company_id = '${CO_ID}' and id = '${webId}'`);
  sql(`insert into hub_docs(company_id, path, parent, doc_id, data, money, version) values ('${CO_ID}', ${lit(WEBDAY)}, ${lit(`projects/${PROJ}/photos`)}, 'web_20261211', ${lit(JSON.stringify({ date: "2026-12-11", building: "", count: 1, source: "web", thumbs: [{ f: "/_blob/" + webId, name: "phone.jpg", by: "Olivia Owner" }] }))}::jsonb, false, 0)`);
  const n0 = dbx.uploads.length;
  const tdDry = await runCopy(["--to-dropbox"]);
  check("to Dropbox: dry run by default, uploads nothing", (up.ok || up.status === 409 || up.status === 400) && tdDry.code === 0 && dbx.uploads.length === n0 && /waiting for Dropbox/.test(tdDry.out), tdDry.out.slice(-300));
  const td = await runCopy(["--to-dropbox", "--apply"]);
  const mine = dbx.uploads.find((u) => u.path === "ns:13387093169/103 Granite Ridge/December 2026/12 - 11 - 26/web_20261211_Olivia-Owner_1.jpg");
  check("to Dropbox: added to the job's day folder as web_<date>_<uploader>_<n>.jpg, mode add, no rename", td.code === 0 && mine && mine.mode === "add" && mine.autorename === false, td.out.slice(-400));
  check("to Dropbox: no GPS / camera data in the copy", mine && (await exifFree(mine.bytes)));
  check("to Dropbox: the website photo records its Dropbox id", /^id:/.test(row(WEBDAY).thumbs[0].dbx || ""));
  const n1 = dbx.uploads.length;
  const td2 = await runCopy(["--to-dropbox", "--apply"]);
  check("to Dropbox: never twice", td2.code === 0 && dbx.uploads.length === n1, td2.out.slice(-200));
  const back = await runCopy(["--apply"]);
  check("the web_ photo is not copied back onto the site", back.code === 0 && !(row(`projects/${PROJ}/photos/ph_20261211`) || { thumbs: [] }).thumbs.some((t) => /^web_/.test(t.name)) && /website photo already on the site/.test(back.out), back.out.slice(-300));

  // leave no open review item for the suites that count Needs Your Call cards
  sql(`delete from hub_docs where company_id = '${CO_ID}' and path = ${lit(`projects/${PROJ}/review/remove-dropbox-${DAY}`)}`);
  server.close();
  done();
})().catch((e) => { console.log("FAIL crashed — " + (e && e.stack || e)); server.close(); process.exit(1); });
