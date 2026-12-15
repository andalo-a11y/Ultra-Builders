// Attaches files pulled from email (or Dropbox / Google Drive) to existing Project Hub records.
// Owner rule 2026-12-08: "Anytime you are scanning the email and you see attachments for a project,
// especially plans, drawings ... it needs to be physically uploaded into the project, not just the link
// to the email." Most staff can't open the office mailbox, so the file itself goes on the record.
//
// Only ADDS: appends to the record's `attachments` list. Never deletes, never changes any other field,
// never adds the same file twice (same sha256 or same name + size already on the record), every write is
// version-checked (a record a person changed meanwhile is retried once from its new version; nothing is
// overwritten). Files on money records (invoices, draws, estimates, change orders) stay office-only:
// the database marks a file non-money only when a non-money record (documents, punch…) references it.
//
//   node scripts/hub-attach.mjs plan  <manifest.json> [...]   (no writes; prints what would happen)
//   node scripts/hub-attach.mjs apply <manifest.json> [...]
//
// Manifest: JSON array of { path: "projects/<id>/<collection>/<docId>", file: "<local path>",
//   name: "<file name as sent>", source: "<https Gmail/Dropbox/Drive URL>", kind?: "invoice"|"waiver"|… }.
// Relative `file` paths are relative to the manifest's folder. A file `applied.json` next to each
// manifest makes reruns safe.
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; the sync key header is added by the network proxy
// (or HUB_SYNC_TOKEN for the rehearsal copy).
import { readFileSync, writeFileSync, statSync, existsSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { dirname, resolve, basename } from "node:path";
import { checkUpload } from "../src/lib/file-sniff.mjs";

const [mode, ...manifests] = process.argv.slice(2);
if (!["plan", "apply"].includes(mode) || !manifests.length) {
  console.error("usage: node scripts/hub-attach.mjs plan|apply <manifest.json> [...]"); process.exit(1);
}
const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); }
const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
const MAX = 52428800, BY = "Claude (email attachments)";
const TYPES = {
  pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp", gif: "image/gif",
  heic: "image/heic", tif: "image/tiff", tiff: "image/tiff",
  doc: "application/msword", docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  csv: "text/csv", txt: "text/plain", dwg: "image/vnd.dwg", dxf: "image/vnd.dxf", zip: "application/zip",
};
export const typeOf = (n) => TYPES[(String(n).split(".").pop() || "").toLowerCase()];
const COLLECTIONS = new Set(["documents", "changeOrders", "estimates", "invoices", "draws", "closeout", "punch"]);

async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    const err = new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`);
    try { err.code = JSON.parse(text).code; } catch {}
    err.status = r.status;
    // 504 = the API gave up waiting: a write refused for a version conflict is retried by the database API itself, endlessly
    // (rehearsal 2026-12-08); sending it again only starts another such loop, so a gateway timeout is not retried.
    if (attempt >= 3 || r.status < 500 || r.status === 504) throw err;
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}
const get = async (path) => (await rpc("hub_sync_get", { p_paths: [path] }))[0];

const cid = await rpc("hub_sync_whoami", {});
if (!cid) { console.error("sync key not accepted"); process.exit(1); }

let added = 0, skipped = 0, failed = 0, bytes = 0;
for (const m of manifests) {
  const base = dirname(resolve(m));
  const items = JSON.parse(readFileSync(m, "utf8"));
  const donePath = resolve(base, "applied.json");
  const done = existsSync(donePath) ? JSON.parse(readFileSync(donePath, "utf8")) : {};
  // group by record so each record gets one write
  const byPath = new Map();
  for (const it of items) {
    const parts = String(it.path || "").split("/");
    if (parts[0] !== "projects" || parts.length !== 4 || !COLLECTIONS.has(parts[2])) { console.log(`SKIP bad path: ${it.path}`); skipped++; continue; }
    if (!/^https:\/\//.test(it.source || "")) { console.log(`SKIP no https source: ${it.path} ${it.name}`); skipped++; continue; }
    const file = resolve(base, it.file);
    if (!existsSync(file)) { console.log(`SKIP missing file: ${it.file}`); skipped++; continue; }
    const name = basename(String(it.name || it.file)).replace(/[\u0000-\u001f]/g, "").slice(0, 200);
    if (!typeOf(name)) { console.log(`SKIP unsupported type: ${name}`); skipped++; continue; }
    const size = statSync(file).size;
    if (size > MAX) { console.log(`SKIP too large (${(size / 1048576).toFixed(1)} MB): ${name}`); skipped++; continue; }
    // 0034: the file's first bytes must be the kind its name says (a text or HTML file named .jpg is never uploaded)
    const head = readFileSync(file).subarray(0, 4096), real = checkUpload(new Uint8Array(head), typeOf(name), name);
    if (!real.ok) { console.log(`SKIP contents don't match the name: ${name} (${real.reason})`); skipped++; continue; }
    const sha = createHash("sha256").update(readFileSync(file)).digest("hex");
    if (done[`${it.path}|${sha}`]) { skipped++; continue; }
    if (!byPath.has(it.path)) byPath.set(it.path, []);
    const list = byPath.get(it.path);
    if (list.some((x) => x.sha === sha)) { skipped++; continue; }
    list.push({ ...it, file, name, size, sha });
  }
  for (const [path, files] of byPath) {
    for (let attempt = 1; attempt <= 2; attempt++) {
      const cur = await get(path);
      if (!cur || cur.version === -1) { console.log(`SKIP record not found: ${path}`); skipped += files.length; break; }
      const have = Array.isArray(cur.data.attachments) ? cur.data.attachments : [];
      const fresh = files.filter((f) => !have.some((a) => a && (a.sha === f.sha || (a.name === f.name && +a.size === f.size))));
      if (!fresh.length) { for (const f of files) done[`${path}|${f.sha}`] = "already"; skipped += files.length; break; }
      const atts = [];
      for (const f of fresh) {
        const id = randomBytes(16).toString("hex"), contentType = typeOf(f.name);
        if (mode === "apply") {
          await rpc("hub_sync_files", { p_files: [{ id, name: f.name, contentType, size: f.size }] });
          const r = await fetch(`${URL_}/storage/v1/object/hub-files/${cid}/${id}`, {
            method: "POST", headers: { apikey: KEY, "x-hub-sync-token": TOKEN, "content-type": contentType, "x-upsert": "false" }, body: readFileSync(f.file),
          });
          if (!r.ok) throw new Error(`upload failed for ${f.name}: ${r.status} ${(await r.text()).slice(0, 200)}`);
          await rpc("hub_mark_stored", { p_ids: [id] });
        }
        const a = { id, name: f.name, contentType, size: f.size, kind: f.kind || "file", url: `/_blob/${id}`, sha: f.sha,
          source: f.source, added: new Date().toISOString(), by: BY };
        atts.push(a);
      }
      if (mode === "plan") { for (const a of atts) console.log(`WOULD ADD ${path} ← ${a.name} (${(a.size / 1048576).toFixed(2)} MB)`); added += atts.length; break; }
      try {
        await rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: { ...cur.data, attachments: [...have, ...atts] }, p_base: cur.version });
        for (const a of atts) { done[`${path}|${a.sha}`] = a.id; bytes += a.size; console.log(`ADDED ${path} ← ${a.name}`); }
        added += atts.length;
        break;
      } catch (e) {
        if (attempt === 2) { console.log(`FAILED ${path}: ${e.message}`); failed += fresh.length; }
        // version moved (someone edited it): re-read and try once more; uploaded files are re-registered with new ids
      }
    }
    if (mode === "apply") writeFileSync(donePath, JSON.stringify(done, null, 1));
  }
}
console.log(`${mode}: ${added} file(s) ${mode === "plan" ? "to add" : "added"} (${(bytes / 1048576).toFixed(1)} MB), ${skipped} skipped, ${failed} failed`);
if (failed) process.exitCode = 2;
