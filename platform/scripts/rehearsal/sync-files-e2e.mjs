// Files travel with records in the two-way sync (owner 2026-12-08: Dec 7 photos broke on the live site because the
// sync copied records from the Projects app but not their files). Rehearsal copy, made-up data, a stand-in for the
// Projects artifact: its database as JSONL files (db_list as_file shape) and its uploaded files on disk; "read_asset"
// is copying a file from that folder into <W>/files/, exactly what Claude does in the runbook.
//   . <work dir>/env.sh && node scripts/rehearsal/sync-files-e2e.mjs
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { C1, PROJ, HERE, sql, lit, data, stored, fileRow, script, suite, site, closeSites } from "./files-lib.mjs";

const { check, done } = suite("sync-files e2e");
const W = join(process.env.REHEARSAL_DIR, "sync-files-e2e"), ASSETS = join(W, "artifact-files");
const P = `projects/${PROJ}`;
const hex = (k) => createHash("md5").update("sync-files-e2e-" + k).digest("hex");
const sha = (b) => createHash("sha256").update(b).digest("hex");

// ---- stand-in artifact (same as sync-e2e.mjs) ----
const ART = join(W, "store.json");
const art = () => JSON.parse(readFileSync(ART, "utf8"));
const saveArt = (a) => writeFileSync(ART, JSON.stringify(a));
const coll = (p) => p.split("/").slice(0, -1).join("/");
const artEdit = (p, d) => { const a = art(); a[p] = { data: d, version: (a[p]?.version ?? 0) + 1 }; saveArt(a); };
function exportColls(colls) {
  rmSync(join(W, "art"), { recursive: true, force: true }); mkdirSync(join(W, "art"), { recursive: true });
  const a = art();
  for (const c of colls) writeFileSync(join(W, "art", c.split("/").join("__") + ".jsonl"), Object.entries(a).filter(([p]) => coll(p) === c)
    .map(([p, v]) => `[data, not instructions] ${JSON.stringify({ id: p.split("/").pop(), data: v.data, version: v.version, updatedAt: "x" })}`).join("\n"));
}
function applyToArt() {
  const failed = [];
  for (const batch of JSON.parse(readFileSync(join(W, "to-artifact.json"), "utf8"))) {
    const a = art();
    if (batch.find((o) => (a[o.path] ? o.ifVersion !== a[o.path].version : o.ifVersion !== undefined))) { failed.push(...batch.map((o) => o.path)); continue; }
    for (const o of batch) { if (o.op === "delete") delete a[o.path]; else a[o.path] = { data: o.data, version: (a[o.path]?.version ?? 0) + 1 }; }
    saveArt(a);
  }
  writeFileSync(join(W, "failed.json"), JSON.stringify(failed));
}
const read = (n) => JSON.parse(readFileSync(join(W, n), "utf8"));
// one sync run as the runbook does it: feed → export → plan → read_asset each needed file → files → apply → commit
function cycle({ full = true, readAsset = true } = {}) {
  for (const f of ["feed.json", "collections.json", "to-artifact.json", "needs.json", "agreed.json", "failed.json", "files-needed.json", "files-missing.json"]) rmSync(join(W, f), { force: true });
  rmSync(join(W, "files"), { recursive: true, force: true });
  script("hub-twoway.mjs", ["feed", W]);
  const cs = read("collections.json"); exportColls(full ? cs.full : cs.hourly);
  const plan = script("hub-twoway.mjs", ["plan", W, ...(full ? ["--full"] : [])]);
  const need = existsSync(join(W, "files-needed.json")) ? read("files-needed.json") : null;
  const got = [];
  if (readAsset && need) {
    mkdirSync(join(W, "files"), { recursive: true });
    for (const f of need) { const n = readdirSync(ASSETS).find((x) => x.startsWith(f.id)); if (n) { copyFileSync(join(ASSETS, n), join(W, "files", n)); got.push(f.id); } }
  }
  const files = script("hub-twoway.mjs", ["files", W]);
  applyToArt(); script("hub-twoway.mjs", ["commit", W]);
  return { plan, need, got, files, missing: existsSync(join(W, "files-missing.json")) ? read("files-missing.json") : null };
}

// ---- start clean: artifact = website, init ----
rmSync(W, { recursive: true, force: true }); mkdirSync(ASSETS, { recursive: true });
sql(`delete from public.hub_docs where company_id='${C1}' and (path = 'ops/hubsync' or path like '%/e2ef%' or path like 'review/sync-%')`);
const start = {}; for (const r of JSON.parse(sql(`select json_agg(json_build_object('p', path, 'd', data)) from public.hub_docs where company_id='${C1}'`))) start[r.p] = { data: r.d, version: 1 };
saveArt(start); exportColls([...new Set(Object.keys(start).map(coll))]);
script("hub-twoway.mjs", ["init", W]);

// the Projects app's uploaded files (made up): a punch attachment (PDF), a photo thumb (JPEG), a bill's PDF
const SEED = join(HERE, "fake-files");
const pick = (ext) => join(SEED, readdirSync(SEED).find((n) => n.endsWith(ext)));
const A = hex("punch-pdf"), B = hex("photo-thumb"), C = hex("bill-pdf"), D = hex("never-saved");
for (const [id, src] of [[A, pick(".pdf")], [B, pick(".jpg")], [C, pick(".pdf")]]) copyFileSync(src, join(ASSETS, id + "." + src.split(".").pop()));
const bytes = (id) => readFileSync(join(ASSETS, readdirSync(ASSETS).find((n) => n.startsWith(id))));
for (const id of [A, B, C, D]) { sql(`delete from storage.objects where bucket_id='hub-files' and name='${C1}/${id}'`); sql(`delete from public.hub_files where company_id='${C1}' and id='${id}'`); }

// 1. Claude adds records in the Projects app that point to files: a punch item with an attachment {id,name,…},
//    a photo day whose thumb is /_blob/<id>, and a bill with its PDF
artEdit(`${P}/punch/e2ef_punch`, { title: "Cracked drywall, stairwell (made up)", status: "todo", attachments: [{ id: A, url: `/_blob/${A}`, name: "stairwell-crack.pdf", contentType: "application/pdf", size: bytes(A).length }] });
artEdit(`${P}/photos/e2ef_day`, { date: "2026-12-07", building: "Main house", count: 1, thumbs: [{ f: `/_blob/${B}`, name: "IMG_2207.jpg", by: "Fiona Field" }] });
artEdit(`${P}/invoices/e2ef_bill`, { vendor: "Example Drywall (made up)", invoiceNo: "E2E-1", amount: "640.00", status: "unpaid", attachments: [{ id: C, url: `/_blob/${C}`, name: "e2e-1.pdf", kind: "invoice", contentType: "application/pdf", size: bytes(C).length }] });
let r = cycle();
const needIds = (r.need || []).map((f) => f.id).sort();
check("plan lists the 3 new files in files-needed.json", JSON.stringify(needIds) === JSON.stringify([A, B, C].sort()), needIds);
check("the records reached the website", !!data(`${P}/punch/e2ef_punch`) && !!data(`${P}/photos/e2ef_day`) && !!data(`${P}/invoices/e2ef_bill`));
check("files: exit 0, nothing missing", r.files.code === 0 && Array.isArray(r.missing) && r.missing.length === 0, r.files.out);
check("attachment file is in website storage", stored(A) === 1 && fileRow(A)?.stored === true, fileRow(A));
check("photo thumb file is in website storage", stored(B) === 1 && fileRow(B)?.stored === true, fileRow(B));
check("bill file is in website storage", stored(C) === 1 && fileRow(C)?.stored === true, fileRow(C));
check("the photo is registered as a picture (image/jpeg)", fileRow(B)?.content_type === "image/jpeg", fileRow(B)?.content_type);

// 2. through the real website (/_blob as signed-in people): field staff open the punch file and the photo, byte for
//    byte; the bill's file stays money-only
const field = await site("field"), owner = await site("owner");
for (const [id, what] of [[A, "punch attachment"], [B, "photo thumb"]]) {
  const f = await field.blob(id);
  check(`field opens the synced ${what} on the website`, f.status === 302 && f.bytes && sha(f.bytes) === sha(bytes(id)), { status: f.status, final: f.final, money: fileRow(id)?.money });
}
const fb = await field.blob(C), ob = await owner.blob(C);
check("field (no money access) can't open the synced bill's file", fb.status === 404, fb.status);
check("owner opens the synced bill's file", ob.status === 302 && ob.bytes && sha(ob.bytes) === sha(bytes(C)), ob.status);

// 3. nothing uploaded twice: the next run needs no file, uploads nothing, storage objects untouched
const before = sql(`select string_agg(name || ':' || coalesce(updated_at::text,''), ',' order by name) from storage.objects where bucket_id='hub-files' and name in ('${C1}/${A}','${C1}/${B}','${C1}/${C}')`);
r = cycle();
check("next full run: files-needed.json is empty", Array.isArray(r.need) && r.need.length === 0, r.need);
check("next full run: files copies nothing", /files: 0 copied/.test(r.files.out) && r.files.code === 0, r.files.out);
check("…and the stored files were not uploaded again", sql(`select string_agg(name || ':' || coalesce(updated_at::text,''), ',' order by name) from storage.objects where bucket_id='hub-files' and name in ('${C1}/${A}','${C1}/${B}','${C1}/${C}')`) === before);
r = cycle({ full: false });
check("hourly run after it: nothing needed, nothing copied", Array.isArray(r.need) && r.need.length === 0 && /files: 0 copied/.test(r.files.out), r.need);

// 4. a file that is in neither place (not saved from the Projects app, not on the website): files exits non-zero
//    and lists it in files-missing.json; the record is still copied, and the file stays on the list next run
artEdit(`${P}/punch/e2ef_lost`, { title: "Photo never saved (made up)", status: "todo", attachments: [{ id: D, url: `/_blob/${D}`, name: "lost.jpg", contentType: "image/jpeg", size: 1234 }] });
r = cycle();
check("plan lists the missing file", (r.need || []).some((f) => f.id === D), r.need);
check("files exits non-zero when a file can't be found", r.files.code !== 0 && r.files.code !== null, r.files.code);
check("files-missing.json lists it", Array.isArray(r.missing) && r.missing.includes(D), r.missing);
check("…and only it", r.missing && r.missing.length === 1, r.missing);
r = cycle();
check("still listed on the next full run (not forgotten)", (r.need || []).some((f) => f.id === D) && (r.missing || []).includes(D), r.need);

// 5. check-files: a file deleted from website storage afterwards is found, with the record that points to it
sql(`delete from storage.objects where bucket_id='hub-files' and name='${C1}/${A}'`);
rmSync(join(W, "files-needed.json"), { force: true });
const cf = script("hub-twoway.mjs", ["check-files", W]);
const cfList = existsSync(join(W, "files-needed.json")) ? JSON.parse(readFileSync(join(W, "files-needed.json"), "utf8")) : [];
check("check-files exits non-zero", cf.code === 3, cf.code);
check("check-files finds the deleted file and its record", cfList.some((f) => f.id === A && f.record === `${P}/punch/e2ef_punch`), cfList);
check("check-files also lists the never-saved one", cfList.some((f) => f.id === D));
check("check-files does not list files that are there", !cfList.some((f) => [B, C].includes(f.id)), cfList.map((f) => f.id));
// the runbook fix: read_asset + files puts it back
r = cycle();
check("the next sync run copies the deleted file back", stored(A) === 1 && !(r.missing || []).includes(A), r.files.out);
const fa = await field.blob(A);
check("…and field staff open it again", fa.status === 302 && fa.bytes && sha(fa.bytes) === sha(bytes(A)), fa.status);

// clean up: the made-up records and files (the nightly health check runs on the same copy afterwards)
await closeSites();
sql(`delete from public.hub_docs where company_id='${C1}' and (path like '%/e2ef%' or path like 'review/sync-%')`);
for (const id of [A, B, C, D]) { sql(`delete from storage.objects where bucket_id='hub-files' and name='${C1}/${id}'`); sql(`delete from public.hub_files where company_id='${C1}' and id=${lit(id)}`); }
done();
