// Copies an export of the "Ultra Builders Projects" artifact into the website's Project Hub.
//
//   node scripts/hub-sync.mjs <export dir> [files dir]
//
// <export dir> holds the artifact's database as JSON, one file per document, laid out by
// path (projects/ar54.json, projects/ar54/invoices/inv_x.json, review/x.json, ops/apsheet.json…),
// exactly as the ArtifactData tool's `out_dir` saves it. [files dir] holds the artifact's
// uploaded files named <asset id>.<ext> (as the Artifact tool saves them).
//
// It authenticates with the company's Project Hub sync key, sent in the x-hub-sync-token
// header. In the cloud environment the network proxy adds that header for the Supabase host,
// so the key is never in this code, the command line or the chat. Elsewhere, set HUB_SYNC_TOKEN.
//
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (the public key the website uses),
//      HUB_SYNC_TOKEN (optional; see above). Node needs NODE_USE_ENV_PROXY=1 behind a proxy.
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

const [exportDir, filesDir] = process.argv.slice(2);
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
if (!exportDir || !URL_ || !KEY) {
  console.error("usage: SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/hub-sync.mjs <export dir> [files dir]");
  process.exit(1);
}
const headers = {
  apikey: KEY,
  "content-type": "application/json",
  "x-hub-sync-token": process.env.HUB_SYNC_TOKEN || "proxy-injected",
};
const SEG = /^[A-Za-z0-9_.~:@+-]{1,200}$/;

async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    if (attempt >= 3 || r.status < 500) throw new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}

// ---- 1. read every document in the export ----
function walk(dir) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const docs = [];
for (const file of walk(exportDir)) {
  if (!file.endsWith(".json")) continue;
  const path = relative(exportDir, file).slice(0, -5).split(sep).join("/");
  const parts = path.split("/");
  if (parts.length < 2 || parts.length % 2 !== 0) continue;   // not a document (e.g. SUMMARY files)
  if (!parts.every((s) => SEG.test(s) && s !== "." && s !== "..")) throw new Error(`bad path: ${path}`);
  const data = JSON.parse(readFileSync(file, "utf8"));
  if (!data || typeof data !== "object" || Array.isArray(data)) throw new Error(`not an object: ${path}`);
  docs.push({ path, data });
}
if (!docs.some((d) => d.path.startsWith("projects/"))) throw new Error("no projects in the export; refusing to sync");
console.log(`documents: ${docs.length}`);

const who = await rpc("hub_sync_whoami", {});
if (!who) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");

// ---- 2. upsert documents in batches ----
let sent = 0;
for (let i = 0; i < docs.length; ) {
  const batch = [];
  let bytes = 0;
  while (i < docs.length && batch.length < 200 && bytes < 800_000) {
    bytes += JSON.stringify(docs[i]).length;
    batch.push(docs[i++]);
  }
  sent += await rpc("hub_sync_docs", { p_docs: batch });
}
console.log(`documents sent: ${sent}`);

// ---- 3. file records: every {id (32 hex), name, …} object, plus /_blob/<id> links ----
const files = new Map();
const visit = (x) => {
  if (Array.isArray(x)) return x.forEach(visit);
  if (!x || typeof x !== "object") return;
  if (typeof x.id === "string" && /^[0-9a-f]{32}$/.test(x.id) && typeof x.name === "string") {
    const prev = files.get(x.id) || {};
    files.set(x.id, {
      id: x.id,
      name: prev.name || x.name || "file",
      contentType: prev.contentType || x.contentType || "",
      size: prev.size || Number(x.size) || Number(x.sizeBytes) || 0,
    });
  }
  Object.values(x).forEach(visit);
};
for (const d of docs) {
  visit(d.data);
  for (const m of JSON.stringify(d.data).matchAll(/\/_blob\/([0-9a-f]{32})/g)) {
    if (!files.has(m[1])) files.set(m[1], { id: m[1], name: "photo.jpg", contentType: "", size: 0 });
  }
}
const local = new Map();
if (filesDir) for (const n of readdirSync(filesDir)) { const m = n.match(/^([0-9a-f]{32})(\.|$)/); if (m) local.set(m[1], join(filesDir, n)); }
const guessType = (name) => {
  const ext = (name.split(".").pop() || "").toLowerCase();
  return { pdf: "application/pdf", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", webp: "image/webp",
           gif: "image/gif", heic: "image/heic", mp4: "video/mp4", mov: "video/quicktime" }[ext] || "application/octet-stream";
};
const list = [...files.values()].map((f) => {
  const p = local.get(f.id);
  return { ...f, contentType: f.contentType || guessType(p || f.name), size: f.size || (p ? statSync(p).size : 0) };
});
for (let i = 0; i < list.length; i += 400) await rpc("hub_sync_files", { p_files: list.slice(i, i + 400) });
console.log(`file records: ${list.length}`);

// ---- 4. upload files the website doesn't have yet ----
const missing = new Set(await rpc("hub_files_missing", {}));
const byId = new Map(list.map((f) => [f.id, f]));
let uploaded = 0;
const notHere = [];
const stored = [];
for (const id of missing) {
  const p = local.get(id);
  if (!p) { notHere.push(id); continue; }
  const r = await fetch(`${URL_}/storage/v1/object/hub-files/${who}/${id}`, {
    method: "POST",
    headers: { apikey: KEY, "x-hub-sync-token": headers["x-hub-sync-token"], "content-type": byId.get(id)?.contentType || "application/octet-stream", "x-upsert": "false" },
    body: readFileSync(p),
  });
  if (r.ok || r.status === 409 || /already exists|Duplicate/i.test(await r.clone().text())) { stored.push(id); uploaded++; }
  else console.error(`upload failed for ${id}: ${r.status} ${(await r.text()).slice(0, 200)}`);
  if (stored.length >= 50) await rpc("hub_mark_stored", { p_ids: stored.splice(0) });
}
if (stored.length) await rpc("hub_mark_stored", { p_ids: stored });
console.log(`files uploaded: ${uploaded}; still to copy: ${notHere.length}`);
if (notHere.length) console.log(`MISSING_FILES ${notHere.join(",")}`);

// ---- 5. finish: drop records the master no longer has; settle who may see each file ----
// HUB_SYNC_PARTIAL=1: the export holds only some records (e.g. one project refreshed by hand),
// so skip this step; otherwise everything not in the export would be dropped.
const removed = process.env.HUB_SYNC_PARTIAL === "1" ? (console.log("partial copy: nothing removed"), 0)
  : await rpc("hub_sync_finish", { p_paths: docs.map((d) => d.path) });
console.log(`records removed (no longer in the master): ${removed}`);
console.log("HUB SYNC OK");
