// Every seeded file is really shown and opens, per role (owner 2026-12-08: photos broke on the live site). The nightly
// copy's made-up records carry real files on every record type (fake-seed.py). This suite:
//   - opens the Hub tabs with pictures as owner and field staff and checks the pictures really load (naturalWidth > 0);
//   - opens every seeded file through the website's /_blob route as owner, office and field: money files (invoices,
//     estimates, draws, change orders) refused to field staff, everything else opens, byte for byte;
//   - checks the shared broken-file guard (media-guard.cjs, loaded by every browser suite) catches a broken picture.
//   . <work dir>/env.sh && node scripts/rehearsal/files-shown.cjs
const guard = require("./media-guard.cjs");
const H = require("./hub-helpers.cjs");
const fs = require("fs"), path = require("path"), crypto = require("crypto");
const { check, done } = H.suite("files shown");
const FF = path.join(__dirname, "fake-files");
const MONEY = new Set(["invoices", "estimates", "draws", "changeOrders"]);
const sha = (b) => crypto.createHash("sha256").update(b).digest("hex");

(async () => {
  const b = await H.chromium.launch();
  // the seeded files and the records that carry them
  const seeded = fs.readdirSync(FF).filter((n) => /^[0-9a-f]{32}\./.test(n)).map((n) => ({ id: n.slice(0, 32), file: path.join(FF, n) }));
  const where = (id) => H.sql(`select coalesce(string_agg(split_part(path, '/', 3), ','), '') from hub_docs where company_id = '${H.CO_ID}' and strpos(data::text, '${id}') > 0`);
  const files = seeded.map((f) => ({ ...f, colls: where(f.id).split(",").filter(Boolean) })).filter((f) => f.colls.length);
  check("every record type carries a seeded file", ["invoices", "punch", "phases", "events", "photos", "documents", "changeOrders", "draws", "estimates", "closeout", "rfis"].every((c) => files.some((f) => f.colls.includes(c))),
    [...new Set(files.flatMap((f) => f.colls))].sort().join(","));

  const owner = await H.login(b, "owner"), office = await H.login(b, "office"), field = await H.login(b, "field");
  const open = async (p, id) => { const r0 = await p.request.get(`${H.BASE}/_blob/${id}`, { maxRedirects: 0 }); if (r0.status() !== 302) return { status: r0.status() }; const r1 = await p.request.get(`${H.BASE}/_blob/${id}`); return { status: 302, body: r1.ok() ? await r1.body() : null }; };
  for (const f of files) {
    const money = f.colls.every((c) => MONEY.has(c)), want = sha(fs.readFileSync(f.file)), label = `${f.colls.join("/")} ${path.basename(f.file).slice(33)}`;
    const o = await open(owner, f.id);
    check(`owner opens the ${label} file`, o.status === 302 && o.body && sha(o.body) === want, o.status);
    const fo = await open(field, f.id);
    if (money) check(`field (no money access) can't open the ${label} file`, fo.status === 404, fo.status);
    else check(`field opens the ${label} file`, fo.status === 302 && fo.body && sha(fo.body) === want, fo.status);
    if (money) { const of = await open(office, f.id); check(`office opens the ${label} file`, of.status === 302, of.status); }
  }

  // the pictures on screen really load
  const photoIds = files.filter((f) => f.colls.includes("photos")).map((f) => f.id);
  for (const p of [owner, field]) {
    await H.openTab(p, "photos");
    await p.waitForFunction((ids) => ids.every((id) => [...document.images].some((i) => i.src.includes(id) && i.complete && i.naturalWidth > 0)), photoIds, { timeout: 15000 }).catch(() => {});
    const shown = await p.evaluate((ids) => ids.map((id) => [...document.images].some((i) => i.src.includes(id) && i.complete && i.naturalWidth > 0)), photoIds);
    check(`${p.who}: Site Photos shows both seeded photos, loaded`, shown.length === 2 && shown.every(Boolean), shown);
    await p.goto(H.BASE + "/messages"); await H.openTab(p, "punch");
    const pid = files.find((f) => f.colls.includes("punch")).id;
    await p.locator(`img[src*="${pid}"]`).first().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});   // card photos load lazily
    await p.waitForFunction((id) => [...document.images].some((i) => i.src.includes(id) && i.complete && i.naturalWidth > 0), pid, { timeout: 10000 }).catch(() => {});
    check(`${p.who}: the punch card's photo loads`, await p.evaluate((id) => [...document.images].some((i) => i.src.includes(id) && i.complete && i.naturalWidth > 0), pid), await p.evaluate(() => location.hash + " " + [...document.images].map((i) => i.src.slice(-40) + ":" + i.naturalWidth).join(" ")));
  }
  for (const t of ["overview", "documents", "rfis", "schedule", "closeout", "calendar"]) await H.openTab(field, t);
  for (const t of ["overview", "invoices", "estimates", "draws", "changeOrders", "documents", "rfis", "schedule", "closeout"]) await H.openTab(owner, t);
  await H.sleep(1500);
  check("no broken picture or file link on any tab so far (owner, field)", guard.problems.length === 0, guard.problems);

  // the guard itself: a photo day pointing at a file the website doesn't have must be caught
  const bad = crypto.createHash("md5").update("files-shown-missing").digest("hex");
  try { H.seed("photos", "fs_broken", { date: "2026-12-02", building: "Garage", count: 1, thumbs: [{ f: "/_blob/" + bad, name: "missing.jpg" }] });
  const n0 = guard.problems.length; guard.silent = true;
  await owner.goto(H.BASE + "/messages"); await H.openTab(owner, "photos");                     // a fresh load (the record was put in by SQL)
  await owner.locator(`img[src*="${bad}"]`).first().scrollIntoViewIfNeeded({ timeout: 5000 }).catch(() => {});
  await H.sleep(3000);
  const caught = guard.problems.slice(n0);
  check("the broken-file guard catches a picture that doesn't load", caught.some((x) => x.includes(bad)), caught);
  H.sql(`delete from hub_docs where company_id = '${H.CO_ID}' and path = 'projects/${H.PROJ}/photos/fs_broken'`);
  guard.problems.splice(n0); guard.silent = false;   // caused on purpose: not a failure of this run
  } finally { H.sql(`delete from hub_docs where company_id = '${H.CO_ID}' and path = 'projects/${H.PROJ}/photos/fs_broken'`); }

  await b.close();
  done();
})().catch((e) => { console.log("FAIL crashed: " + e.message); process.exit(1); });
