// Makes small previews (≤ 512 px JPEG) of the Project Hub photos already stored, so lists, grids and the Overview
// load ~40 KB per photo instead of 2–3 MB (speed, owner complaint 2026-12-09). New uploads make their own preview in
// the browser (src/hub/shim.ts); this is for the photos stored before that. Safe to run again: it only does the
// photos that still have no stored preview. Needs migration 0031 (owner's OK) on the database first.
//
//   node scripts/hub-thumbs.mjs [--dry-run] [--min-kb 300]
//
// Each preview is stored as "<photo id>.thumb.jpg" with the photo's own money setting (hub_sync_thumb_add), so field
// staff get previews only of the photos they may open; /_blob/<id>?s=t sends it after checking access to the photo.
// It authenticates with the company's Project Hub sync key (x-hub-sync-token), like scripts/hub-sync.mjs: in the
// cloud environment the network proxy adds that header, so the key is never in this code, the command line or the
// chat. Elsewhere, set HUB_SYNC_TOKEN.
//
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (the public key the website uses), HUB_SYNC_TOKEN (optional; see above).
// Node needs NODE_USE_ENV_PROXY=1 behind a proxy.
import { createHash } from "node:crypto";
import sharp from "sharp";

const args = process.argv.slice(2);
const dry = args.includes("--dry-run");
const minKb = Number(args[args.indexOf("--min-kb") + 1]) || 300;
const URL_ = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const KEY = process.env.SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
if (!URL_ || !KEY) {
  console.error("usage: SUPABASE_URL=… SUPABASE_PUBLISHABLE_KEY=… node scripts/hub-thumbs.mjs [--dry-run] [--min-kb 300]");
  process.exit(1);
}
const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
const ID = /^[0-9a-f]{32}$/;

async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    if (attempt >= 3 || r.status < 500) throw new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`);
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}

const who = await rpc("hub_sync_whoami", {});
if (!who) throw new Error("the sync key was not accepted (check the x-hub-sync-token credential)");
const todo = (await rpc("hub_sync_thumb_todo", { p_min_bytes: minKb * 1024 })).filter((f) => ID.test(f.id));
const mb = (n) => (n / 1048576).toFixed(1);
console.log(`photos without a preview (≥ ${minKb} KB): ${todo.length}, ${mb(todo.reduce((s, f) => s + Number(f.size_bytes), 0))} MB`);
if (dry) process.exit(0);

let made = 0, failed = 0, bytes = 0;
const stored = [];
for (const f of todo) {
  try {
    const r = await fetch(`${URL_}/storage/v1/object/authenticated/hub-files/${who}/${f.id}`, { headers: { apikey: KEY, "x-hub-sync-token": TOKEN } });
    if (!r.ok) throw new Error(`download ${r.status}`);
    const jpg = await sharp(Buffer.from(await r.arrayBuffer()), { failOn: "none" })
      .rotate()                                            // keep the photo's EXIF orientation (the browser does the same)
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 74, mozjpeg: true })
      .toBuffer();                                         // no metadata copied: GPS etc. stay only in the original
    const tid = createHash("md5").update(`${f.id}:thumb`).digest("hex");
    await rpc("hub_sync_thumb_add", { p_photo: f.id, p_thumb: tid, p_size: jpg.length });
    const up = await fetch(`${URL_}/storage/v1/object/hub-files/${who}/${tid}`, {
      method: "POST",
      headers: { apikey: KEY, "x-hub-sync-token": TOKEN, "content-type": "image/jpeg", "x-upsert": "false" },
      body: jpg,
    });
    if (!(up.ok || up.status === 409 || /already exists|Duplicate/i.test(await up.clone().text()))) throw new Error(`upload ${up.status}`);
    stored.push(tid); made++; bytes += jpg.length;
    if (stored.length >= 50) await rpc("hub_mark_stored", { p_ids: stored.splice(0) });
  } catch (e) {
    failed++;
    console.error(`preview failed for ${f.id}: ${e.message}`);
  }
}
if (stored.length) await rpc("hub_mark_stored", { p_ids: stored });
console.log(`previews made: ${made} (${mb(bytes)} MB); failed: ${failed}`);
if (failed) process.exit(2);
