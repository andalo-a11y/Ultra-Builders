// hub-attach.mjs end to end (owner 2026-12-08: email attachments go onto the project record as real files, not Gmail
// links). Rehearsal copy, made-up records and files. Checks: PDF/JPG/DOCX onto a document, an invoice, a draw and a change
// order; plan writes nothing; reruns are no-ops (applied.json, and the sha on the record when applied.json is gone);
// a record a person changes between read and write is retried, never overwritten; bad paths, non-https sources,
// unsupported types, >50 MB files are skipped; files on money records stay money-only through the website's /_blob route.
//   . <work dir>/env.sh && node scripts/rehearsal/attach-e2e.mjs
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync, existsSync, closeSync, openSync, ftruncateSync } from "node:fs";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { C1, PROJ, HERE, env, sql, lit, doc, data, stored, fileRow, script, suite, site, closeSites, webWrite, writeSql, rollbacksPerSec, restartApi } from "./files-lib.mjs";

const { check, done } = suite("hub-attach e2e");
const W = join(process.env.REHEARSAL_DIR, "attach-e2e"), M1 = join(W, "run1"), M2 = join(W, "run2"), M3 = join(W, "run3");
const P = `projects/${PROJ}`;
const DOC = `${P}/documents/e2ea_doc`, INV = `${P}/invoices/e2ea_inv`, DRW = `${P}/draws/e2ea_drw`, CO = `${P}/changeOrders/e2ea_co`;
const sha = (b) => createHash("sha256").update(b).digest("hex");
const GMAIL = "https://mail.google.com/mail/u/0/#all/e2e-made-up";
const HOOK = ["--import", join(HERE, "race-hook.mjs")];

// ---- clean start: made-up records, made-up files ----
rmSync(W, { recursive: true, force: true }); for (const d of [M1, M2, M3]) mkdirSync(d, { recursive: true });
const oldIds = JSON.parse(sql(`select coalesce(json_agg(a->>'id'), '[]') from public.hub_docs d, jsonb_array_elements(coalesce(d.data->'attachments','[]')) a where d.company_id='${C1}' and d.path like '%/e2ea_%'`));
sql(`delete from public.hub_docs where company_id='${C1}' and path like '%/e2ea_%'`);
for (const id of oldIds) { sql(`delete from storage.objects where bucket_id='hub-files' and name=${lit(C1 + "/" + id)}`); sql(`delete from public.hub_files where company_id='${C1}' and id=${lit(id)}`); }
webWrite("owner@rehearsal.test", DOC, "set", { title: "Foundation plan (made up)", type: "plans", discipline: "Structural", rev: "Rev 1", status: "current", source: GMAIL });
webWrite("owner@rehearsal.test", INV, "set", { vendor: "Example Concrete (made up)", invoiceNo: "E2EA-7", amount: "3100.00", status: "unpaid", attachments: [] });
webWrite("owner@rehearsal.test", DRW, "set", { number: 41, status: "draft", requestedDate: "2026-12-01", notes: "" });
webWrite("owner@rehearsal.test", CO, "set", { number: 41, description: "Extra footing (made up)", status: "pending", amount: 900 });
const before = Object.fromEntries([DOC, INV, DRW, CO].map((p) => [p, doc(p)]));
const SEQ0 = sql(`select coalesce(max(seq), 0) from public.hub_changes`);   // history of earlier runs is kept: only look past this

const SEED = join(HERE, "fake-files"), seedOf = (ext) => join(SEED, readdirSync(SEED).find((n) => n.endsWith(ext)));
const put = (dir, name, src) => { copyFileSync(src, join(dir, name)); return readFileSync(join(dir, name)); };
const files = { "plan.pdf": put(M1, "plan.pdf", seedOf(".pdf")), "site.jpg": put(M1, "site.jpg", seedOf(".jpg")), "spec.docx": put(M1, "spec.docx", seedOf(".docx")) };
put(M1, "spec-copy.docx", seedOf(".docx")); put(M1, "evil.exe", seedOf(".pdf"));
writeFileSync(join(M1, "fake.jpg"), "a text file named .jpg (0034: never uploaded)\n".repeat(20));
const big = join(M1, "huge.pdf"); const fd = openSync(big, "w"); ftruncateSync(fd, 51 * 1048576); closeSync(fd);   // 51 MB (sparse)
const ok = (path, file, name = file) => ({ path, file, name, source: GMAIL });
const manifest1 = [
  ok(DOC, "plan.pdf"), ok(DOC, "site.jpg"), ok(DOC, "spec.docx"),
  { ...ok(INV, "plan.pdf", "e2ea-7-invoice.pdf"), kind: "invoice" },
  ok(DRW, "plan.pdf", "draw-41-backup.pdf"),
  ok(CO, "spec.docx", "co-41.docx"),
  ok(CO, "spec-copy.docx", "co-41-copy.docx"),                                 // same bytes as co-41.docx: added once
  ok(`${P}/phases/ph1`, "plan.pdf"),                                         // collection not allowed
  ok(`${P}/invoices`, "plan.pdf"),                                           // not a record path
  ok(`projects/../invoices/e2ea_inv`, "plan.pdf"),                            // path trick: no such record
  ok(`${P}/documents/e2ea_nope`, "plan.pdf"),                                // record doesn't exist
  { ...ok(DOC, "plan.pdf", "plain-http.pdf"), source: "http://mail.google.com/x" },
  { ...ok(DOC, "plan.pdf", "js.pdf"), source: "javascript:alert(1)" },
  ok(DOC, "evil.exe"),
  ok(DOC, "fake.jpg"),                                                        // not a photo inside (0034)
  ok(DOC, "huge.pdf"),
  ok(DOC, "not-there.pdf"),
];
writeFileSync(join(M1, "manifest.json"), JSON.stringify(manifest1, null, 1));
const attIds = (p) => ((data(p) || {}).attachments || []).map((a) => a.id);
const versions = () => [DOC, INV, DRW, CO].map((p) => doc(p).version).join(",");

// 1. plan: says what it would do, writes nothing
let r = script("hub-attach.mjs", ["plan", join(M1, "manifest.json")]);
check("plan: 6 files would be added", /plan: 6 file\(s\) to add/.test(r.out), r.out.split("\n").pop());
check("plan: no record changed, nothing uploaded, no applied.json", versions() === Object.values(before).map((d) => d.version).join(",") && !existsSync(join(M1, "applied.json")));

// 2. apply
r = script("hub-attach.mjs", ["apply", join(M1, "manifest.json")]);
check("apply: exit 0, 6 added, 11 skipped, 0 failed", r.code === 0 && /apply: 6 file\(s\) added .*, 11 skipped, 0 failed/.test(r.out), r.out.split("\n").filter(Boolean).pop());
for (const [what, re] of [["bad collection", /SKIP bad path: .*phases\/ph1/], ["not a record path", /SKIP bad path: .*\/invoices$/m], ["non-https source (http)", /SKIP no https source: .* plain-http\.pdf/],
  ["non-https source (javascript:)", /SKIP no https source: .* js\.pdf/], ["unsupported type", /SKIP unsupported type: evil\.exe/], ["contents don't match the name", /SKIP contents don.t match the name: fake\.jpg/], ["over 50 MB", /SKIP too large \(51\.0 MB\): huge\.pdf/],
  ["missing file", /SKIP missing file: not-there\.pdf/], ["record that doesn't exist", /SKIP record not found: .*e2ea_nope/], ["path trick", /SKIP record not found: projects\/\.\.\/invoices/]]) {
  check(`skipped: ${what}`, re.test(r.out));
}
const names = (p) => ((data(p) || {}).attachments || []).map((a) => a.name);
check("document has plan.pdf, site.jpg, spec.docx", JSON.stringify(names(DOC)) === JSON.stringify(["plan.pdf", "site.jpg", "spec.docx"]), names(DOC));
check("invoice has its PDF (kind invoice)", JSON.stringify(names(INV)) === '["e2ea-7-invoice.pdf"]' && data(INV).attachments[0].kind === "invoice", data(INV).attachments);
check("draw has its PDF", JSON.stringify(names(DRW)) === '["draw-41-backup.pdf"]', names(DRW));
check("change order has its DOCX once (same file twice in the manifest)", JSON.stringify(names(CO)) === '["co-41.docx"]', names(CO));
const all = [DOC, INV, DRW, CO].flatMap((p) => data(p).attachments);
check("every attachment: 32-hex id, /_blob/<id> link, sha, https source, type", all.every((a) => /^[0-9a-f]{32}$/.test(a.id) && a.url === `/_blob/${a.id}` && /^[0-9a-f]{64}$/.test(a.sha) && a.source === GMAIL && a.contentType),
  all.find((a) => !(/^[0-9a-f]{32}$/.test(a.id) && a.url === `/_blob/${a.id}`)));
check("DOCX stored with the Word type", data(DOC).attachments[2].contentType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
check("every file is in website storage and marked stored", all.every((a) => stored(a.id) === 1 && fileRow(a.id)?.stored === true));
const strip = (d) => { const x = { ...d }; delete x.attachments; return JSON.stringify(x); };
check("only the attachments list changed on each record", [DOC, INV, DRW, CO].every((p) => strip(data(p)) === strip(before[p].data)));
check("phase ph1 untouched", !JSON.stringify(data(`${P}/phases/ph1`)).includes(GMAIL));
check("document files are visible to field staff (money off)", data(DOC).attachments.every((a) => fileRow(a.id).money === false), data(DOC).attachments.map((a) => fileRow(a.id).money));
check("invoice / draw / change-order files stay money-only", [INV, DRW, CO].every((p) => data(p).attachments.every((a) => fileRow(a.id).money === true)));

// 3. through the real website's /_blob route with the rehearsal logins
const field = await site("field"), owner = await site("owner"), office = await site("office");
const byName = { "plan.pdf": files["plan.pdf"], "site.jpg": files["site.jpg"], "spec.docx": files["spec.docx"] };
for (const a of data(DOC).attachments) {
  const b = await field.blob(a.id);
  check(`field opens the document's ${a.name} (same bytes)`, b.status === 302 && b.bytes && sha(b.bytes) === sha(byName[a.name]), { status: b.status, final: b.final });
}
for (const p of [INV, DRW, CO]) {
  const a = data(p).attachments[0], f = await field.blob(a.id), o = await owner.blob(a.id);
  check(`field (no money access) can't open ${a.name}`, f.status === 404, f.status);
  check(`owner opens ${a.name}`, o.status === 302 && o.bytes && o.bytes.length === a.size, o.status);
}
const of = await office.blob(data(INV).attachments[0].id);
check("office opens the invoice's file", of.status === 302, of.status);

// 4. reruns are no-ops: applied.json, then (applied.json gone) the sha on the record
const v1 = versions(), n1 = Number(sql(`select count(*) from public.hub_files where company_id='${C1}'`));
r = script("hub-attach.mjs", ["apply", join(M1, "manifest.json")]);
check("rerun: 0 added, no record written, no file registered", /apply: 0 file\(s\) added/.test(r.out) && versions() === v1 && Number(sql(`select count(*) from public.hub_files where company_id='${C1}'`)) === n1, r.out.split("\n").filter(Boolean).pop());
rmSync(join(M1, "applied.json"));
r = script("hub-attach.mjs", ["apply", join(M1, "manifest.json")]);
check("applied.json deleted: still 0 added (sha already on the record), nothing uploaded", /apply: 0 file\(s\) added/.test(r.out) && versions() === v1 && Number(sql(`select count(*) from public.hub_files where company_id='${C1}'`)) === n1, r.out.split("\n").filter(Boolean).pop());

// 5. the conflict answer itself: a write with an old version must be refused AT ONCE (the scripts then re-read and
//    retry). Found 2026-12-08: the database raises SQLSTATE 40001 for this, and the database API (PostgREST) retries
//    40001 by itself, forever, so the script hangs and the database keeps failing the same write until the API restarts.
async function staleWrite() {
  const ac = new AbortController(), t = Date.now(), timer = setTimeout(() => ac.abort(), 10000);
  try {
    const res = await fetch(`${env.SUPABASE_URL}/rest/v1/rpc/hub_sync_write`, { method: "POST", signal: ac.signal, headers: { apikey: env.SUPABASE_PUBLISHABLE_KEY, "content-type": "application/json", "x-hub-sync-token": env.HUB_SYNC_TOKEN },
      body: JSON.stringify({ p_path: INV, p_op: "set", p_data: { vendor: "stale" }, p_base: 1 }) });
    return { status: res.status, secs: (Date.now() - t) / 1000, body: (await res.text()).slice(0, 160) };
  } catch (e) { return { status: "no answer in 10 s", secs: (Date.now() - t) / 1000 }; } finally { clearTimeout(timer); }
}
const sw = await staleWrite(), loop0 = rollbacksPerSec();
check("a write with an old version is refused at once (answer within 10 s)", typeof sw.status === "number" && sw.status >= 400 && sw.status < 500 && sw.secs < 10, sw);
check("…and the database isn't left retrying it", loop0 < 20, `${loop0} failed transactions/s`);
check("…and the record is unchanged", data(INV).vendor === "Example Concrete (made up)");
if (loop0 >= 20) restartApi();
// run a script with a person's edit landing between its read and write; afterwards, no retry loop may be left running
function race(dir, path, sqlText, times = 1) {
  const r = script("hub-attach.mjs", ["apply", join(dir, "manifest.json")], { node: HOOK, timeout: 75000, env: { RACE_PATH: path, RACE_TIMES: String(times), RACE_SQL: sqlText } });
  const loop = rollbacksPerSec();
  if (loop >= 20) restartApi();
  return { ...r, loop };
}

// 6. a person changes the invoice between the script's read and its write: retried from the new version
copyFileSync(seedOf(".jpg"), join(M2, "receipt.jpg"));
writeFileSync(join(M2, "manifest.json"), JSON.stringify([{ ...ok(INV, "receipt.jpg"), kind: "receipt" }]));
r = race(M2, INV, writeSql("office@rehearsal.test", INV, "merge", { notes: "Office: called about the pump truck (made up)" }));
const inv = data(INV);
check("race: the person's change happened mid-run", /race-hook: a person changed/.test(r.out));
check("race: finished promptly (under 20 s)", r.secs < 20, `${Math.round(r.secs)} s`);
check("race: no retry loop left on the database", r.loop < 20, `${r.loop} failed transactions/s`);
check("race: retried and added (exit 0)", r.code === 0 && /ADDED .*receipt\.jpg/.test(r.out), r.out.split("\n").filter(Boolean).pop());
check("race: the person's change is kept (not overwritten)", inv.notes === "Office: called about the pump truck (made up)", inv.notes);
check("race: the earlier attachment is kept and the new one added", JSON.stringify(inv.attachments.map((a) => a.name)) === '["e2ea-7-invoice.pdf","receipt.jpg"]', inv.attachments.map((a) => a.name));

// 7. the record keeps changing (both tries lose): nothing overwritten, reported FAILED, exit 2, next run adds it
writeFileSync(join(M3, "lien-waiver.pdf"), Buffer.concat([readFileSync(seedOf(".pdf")), Buffer.from("% lien waiver (made up)\n")]));   // different bytes from the draw backup
writeFileSync(join(M3, "manifest.json"), JSON.stringify([{ ...ok(DRW, "lien-waiver.pdf"), kind: "waiver" }]));
r = race(M3, DRW, writeSql("office@rehearsal.test", DRW, "merge", { notes: "Office edit {n} (made up)" }), 2);
check("busy record: finished promptly, no retry loop left", r.secs < 20 && r.loop < 20, { secs: Math.round(r.secs), loop: r.loop });
check("busy record: FAILED and exit 2", r.code === 2 && /FAILED .*e2ea_drw/.test(r.out), r.code);
check("busy record: the person's change is kept, no attachment written", data(DRW).notes === "Office edit 2 (made up)" && names(DRW).length === 1, { notes: data(DRW).notes, names: names(DRW) });
check("busy record: not marked done in applied.json", !Object.keys(existsSync(join(M3, "applied.json")) ? JSON.parse(readFileSync(join(M3, "applied.json"), "utf8")) : {}).some((key) => key.startsWith(DRW)));
r = script("hub-attach.mjs", ["apply", join(M3, "manifest.json")]);
check("busy record: the next run adds it", r.code === 0 && JSON.stringify(names(DRW)) === '["draw-41-backup.pdf","lien-waiver.pdf"]', names(DRW));
check("hub_changes keeps the person's edit as the write's 'before'", sql(`select count(*) from public.hub_changes where company_id='${C1}' and path=${lit(DRW)} and seq > ${SEQ0} and source='sync' and before->>'notes' = 'Office edit 2 (made up)'`) === "1");

await closeSites();
// leave the made-up records out of later suites
const ids = JSON.parse(sql(`select coalesce(json_agg(a->>'id'), '[]') from public.hub_docs d, jsonb_array_elements(coalesce(d.data->'attachments','[]')) a where d.company_id='${C1}' and d.path like '%/e2ea_%'`));
sql(`delete from public.hub_docs where company_id='${C1}' and path like '%/e2ea_%'`);
for (const id of ids) { sql(`delete from storage.objects where bucket_id='hub-files' and name=${lit(C1 + "/" + id)}`); sql(`delete from public.hub_files where company_id='${C1}' and id=${lit(id)}`); }
done();
