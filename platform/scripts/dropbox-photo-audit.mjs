// Daily Dropbox → Project Hub photo audit (owner 2026-12-09: "I don't see any 40 Mount Wilson bathroom photos" —
// every photo in the jobsite Dropbox must also be on the project in the Hub, checked thoroughly every day).
//
// Claude's Dropbox connector is the only way into Dropbox (read-only, no app key), so a run has three steps:
//   1. LIST   Claude lists every mapped job folder of "Jobsite Progress Photos Hub" with the Dropbox connector
//             (list_folder, recursive, max_results 600, following every cursor until has_more is false) and saves
//             the merged entries as one JSON file (array of list_folder entries, or {entries:[...]}).
//   2. AUDIT  node scripts/dropbox-photo-audit.mjs audit <listing.json> <workdir>
//             Compares every day folder with the project's photo records (projects/<id>/photos/<day>) and writes
//             <workdir>/plan.json (what is missing, per day) and <workdir>/preview-ids-<n>.json (Dropbox file ids,
//             100 per file). Nothing is written to the Hub.
//   3. FETCH  For each preview-ids file Claude calls the connector's file_preview with those ids (the big result is
//             saved to a tool-results file) and downloads each thumbnail_url at once (1024 px JPEG, no camera/GPS
//             data) to <workdir>/previews/<file id without "id:">.jpg.
//   4. APPLY  node scripts/dropbox-photo-audit.mjs apply <workdir>
//             Uploads each downloaded preview to website storage and adds it to that day's photo record
//             (creates the record for a day the Hub doesn't have). Add-only, version-checked, never deletes,
//             never adds the same photo twice (Dropbox file id, name or sha256 already on the record).
//
// Rules (04-projects-app/RULES.md "Site photos" + §9): job folder → project map below; 40 Mt Wilson Way: "Deck Project"
// subfolder → deck, everything else → bathroom remodel (owner 2026-12-09). Day = the day-folder name; loose photos in a
// month folder are dated from their file names only when every name carries the same date, otherwise reported.
// A day folder that is an exact copy (same names + sizes) of another is skipped. Videos are never uploaded here; they
// are listed (the Photos tab opens them in Dropbox). Unmapped job folders are listed, never loaded.
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY; sync key header via the network proxy (or HUB_SYNC_TOKEN).
import { readFileSync, writeFileSync, mkdirSync, existsSync, statSync } from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const NS = "ns:13387093169//", ROOT = "/Jobsite Progress Photos Hub/";
export const JOBS = {
  "545 W Columbia": "545-w-columbia", "Peaks Unit 617": "peaks-617", "Peaks Hotel Unit 546-48": "peaks-546",
  "110 Lawson Overlook CABIN": "110-lawson-cabin", "225 N Willow": "225-n-willow", "150 Fox Farm Road": "150-fox-farm",
  "306 N Willow": "306-n-willow", "122 Adams Way": "122-adams-way", "103 Granite Ridge": "103-granite-ridge",
  "811 Butcher Creek": "811-butcher-creek",   // RULES "Site photos", added 2026-12-10
  "40 Mt Wilson Way": (building) => (/^deck project$/i.test(building || "") ? "40-mt-wilson-deck" : "40-mt-wilson-bathroom"),
};
export const IMG = /\.(jpe?g|png|heic|heif|webp)$/i, VID = /\.(mov|mp4|m4v|avi|3gp)$/i;
const MONTH = /^(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{4}$/i;
const MON = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
export const enc = (p) => p.split("/").filter(Boolean).map(encodeURIComponent).join("/");
export const display = (ns) => ROOT + ns.slice(NS.length);
export const isMonth = (s) => MONTH.test(String(s).trim()) || /^novemeber\s+\d{4}$/i.test(String(s).trim());

// "05 - 28 - 26", "1-23-26 - Progress Pics", "2 -27 - 26", "12 - 7 - 26" → YYYY-MM-DD
export function dayDate(name) {
  const n = String(name || "").match(/\d+/g);
  if (!n || n.length < 3) return null;
  const [m, d] = [+n[0], +n[1]]; let y = +n[2]; if (y < 100) y += 2000;
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 2020 || y > 2100) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}
// "Photo Jun 04 2026, 9 07 03 AM.jpg" → 2026-06-04
export function nameDate(name) {
  const m = /(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})\s+(\d{4})/i.exec(String(name || ""));
  return m ? `${m[3]}-${String(MON[m[1].toLowerCase()]).padStart(2, "0")}-${m[2].padStart(2, "0")}` : null;
}

// Groups listing entries into day folders: {project, building, date, dateFrom, folder (ns), files[]}
export function groupDays(entries) {
  const days = new Map(), unmapped = new Set();
  for (const e of entries) {
    if (!e || e.object_type !== "file" || !String(e.path || "").startsWith(NS)) continue;
    const parts = e.path.slice(NS.length).split("/"), job = parts[0], mid = parts.slice(1, -1);
    if (!(job in JOBS)) { unmapped.add(job); continue; }
    const mi = mid.findIndex(isMonth);
    const building = mi > 0 ? mid.slice(0, mi).join(" / ") : null;
    const map = JOBS[job], project = typeof map === "function" ? map(building) : map;
    const folder = e.path.slice(0, e.path.lastIndexOf("/"));
    if (!days.has(folder)) {
      const dayName = mi >= 0 && mid.length > mi + 1 ? mid[mi + 1] : null;
      days.set(folder, { project, job, building, dayName, monthOnly: mi >= 0 && mid.length === mi + 1, folder, files: [] });
    }
    days.get(folder).files.push(e);
  }
  for (const d of days.values()) {
    d.date = d.dayName ? dayDate(d.dayName) : null; d.dateFrom = d.date ? "folder" : null;
    if (!d.date) {   // loose photos in a month folder, or a folder named without a date: use the file names if they agree
      const ds = new Set(d.files.filter((f) => IMG.test(f.name)).map((f) => nameDate(f.name)));
      if (ds.size === 1 && [...ds][0]) { d.date = [...ds][0]; d.dateFrom = "file names"; }
    }
  }
  return { days: [...days.values()], unmapped: [...unmapped] };
}

const URL_ = process.env.SUPABASE_URL, KEY = process.env.SUPABASE_PUBLISHABLE_KEY;
const TOKEN = process.env.HUB_SYNC_TOKEN || "proxy-injected";
const headers = { apikey: KEY, "content-type": "application/json", "x-hub-sync-token": TOKEN };
async function rpc(name, body) {
  for (let attempt = 1; ; attempt++) {
    const r = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
    const text = await r.text();
    if (r.ok) return text ? JSON.parse(text) : null;
    const err = new Error(`${name} failed (${r.status}): ${text.slice(0, 300)}`); err.status = r.status;
    if (attempt >= 3 || r.status < 500 || r.status === 504) throw err;
    await new Promise((res) => setTimeout(res, 1000 * attempt));
  }
}
async function hubPhotoDocs(projects) {   // all photo records of these projects, from the sync list + change log
  const st = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
  const paths = new Set(Object.keys((st && st.data && st.data.h) || {}));
  for (let seq = Number(st?.data?.seq) || 0; ;) {
    const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 });
    if (!rows.length) break;
    for (const c of rows) if (c.op !== "delete") paths.add(c.path);
    seq = rows[rows.length - 1].seq;
  }
  const want = [...paths].filter((p) => projects.some((id) => p.startsWith(`projects/${id}/photos/`)));
  const out = new Map();
  for (let i = 0; i < want.length; i += 400) for (const r of await rpc("hub_sync_get", { p_paths: want.slice(i, i + 400) })) if (r.version !== -1) out.set(r.path, r);
  return out;
}

async function audit(listingPath, W) {
  const raw = JSON.parse(readFileSync(listingPath, "utf8"));
  const entries = Array.isArray(raw) ? raw : Array.isArray(raw.entries) ? raw.entries : Object.values(raw);
  const { days, unmapped } = groupDays(entries);
  const projects = [...new Set(days.map((d) => d.project))];
  const docs = await hubPhotoDocs(projects);
  const byFolder = new Map();
  for (const [p, r] of docs) if (r.data && r.data.folder) byFolder.set(r.data.folder, p);
  // exact copies of another day folder (same names + sizes) are skipped
  const sig = (d) => d.files.map((f) => `${f.name}|${f.file?.size}`).sort().join("\n");
  const seenSig = new Map(), plan = { at: new Date().toISOString(), days: [], skipped: [], videos: [], unmapped };
  for (const d of [...days].sort((a, b) => a.folder.length - b.folder.length || a.folder.localeCompare(b.folder))) {
    const s = sig(d);
    if (seenSig.has(s)) { plan.skipped.push({ folder: display(d.folder), why: `exact copy of ${display(seenSig.get(s))}` }); continue; }
    seenSig.set(s, d.folder);
    const vids = d.files.filter((f) => VID.test(f.name)), imgs = d.files.filter((f) => IMG.test(f.name));
    for (const v of vids) plan.videos.push({ project: d.project, folder: display(d.folder), name: v.name, size: v.file?.size || 0 });
    if (!d.date) { plan.skipped.push({ folder: display(d.folder), why: "no date in the folder name and the photo names disagree" }); continue; }
    const pd = display(d.folder);
    let path = byFolder.get(pd);
    if (!path) {
      const base = `projects/${d.project}/photos/ph_${d.date.replace(/-/g, "")}${d.building ? "_" + slug(d.building) : ""}`;
      path = base; for (let n = 2; docs.has(path) && docs.get(path).data?.folder !== pd; n++) path = `${base}_${n}`;
    }
    const cur = docs.get(path)?.data || null, thumbs = (cur && cur.thumbs) || [];
    const have = new Set(thumbs.flatMap((t) => [t.id, t.name]).filter(Boolean));
    const missing = imgs.filter((f) => !have.has(f.file_id) && !have.has(f.name));
    const latest = d.files.map((f) => f.modified_time || "").sort().pop() || "";
    plan.days.push({ path, exists: !!cur, project: d.project, date: d.date, dateFrom: d.dateFrom, building: d.building || null,
      folder: pd, folderId: null, count: imgs.length + vids.length, latestModified: latest,
      jobUrl: "https://www.dropbox.com/home/" + enc(ROOT + d.job), folderUrl: "https://www.dropbox.com/home/" + enc(pd),
      onHub: thumbs.length, missing: missing.map((f) => ({ id: f.file_id, name: f.name, size: f.file?.size || 0, url: "https://www.dropbox.com/preview/" + enc(display(f.path)) })) });
  }
  // folder ids come from the folder entries of the listing
  const folderIds = new Map(entries.filter((e) => e && e.object_type === "folder").map((e) => [display(e.path), e.file_id]));
  for (const d of plan.days) d.folderId = folderIds.get(d.folder) || null;
  mkdirSync(join(W, "previews"), { recursive: true });
  writeFileSync(join(W, "plan.json"), JSON.stringify(plan, null, 1));
  const ids = plan.days.flatMap((d) => d.missing.map((m) => m.id));
  for (let i = 0, n = 1; i < ids.length; i += 100, n++) writeFileSync(join(W, `preview-ids-${n}.json`), JSON.stringify(ids.slice(i, i + 100)));
  const per = {};
  for (const d of plan.days) { const p = (per[d.project] ||= { days: 0, newDays: 0, missing: 0 }); p.days++; if (!d.exists) p.newDays++; p.missing += d.missing.length; }
  console.log(JSON.stringify(per, null, 1));
  console.log(`audit: ${ids.length} photo(s) in Dropbox not on the Hub, ${plan.videos.length} video(s) listed, ${plan.skipped.length} folder(s) skipped, unmapped job folders: ${unmapped.join(", ") || "none"}`);
}

async function apply(W) {
  const plan = JSON.parse(readFileSync(join(W, "plan.json"), "utf8"));
  const cid = await rpc("hub_sync_whoami", {});
  if (!cid) { console.error("sync key not accepted"); process.exit(1); }
  const now = new Date().toISOString(), report = {};
  let added = 0, failed = 0, noFile = 0;
  for (const d of plan.days) {
    const todo = d.missing.filter((m) => existsSync(join(W, "previews", m.id.replace(/^id:/, "") + ".jpg")));
    noFile += d.missing.length - todo.length;
    if (!todo.length) continue;
    for (let attempt = 1; attempt <= 2; attempt++) {
      const [cur] = await rpc("hub_sync_get", { p_paths: [d.path] });
      const base = cur && cur.version !== -1 ? cur.version : -1, data = base === -1 ? null : cur.data;
      if (data && data.folder && data.folder !== d.folder) { console.log(`SKIP ${d.path}: record is for another folder`); break; }
      const thumbs = Array.isArray(data?.thumbs) ? data.thumbs.slice() : [];
      const have = new Set(thumbs.flatMap((t) => [t.id, t.name, t.sha]).filter(Boolean));
      const fresh = [];
      for (const m of todo) {
        const file = join(W, "previews", m.id.replace(/^id:/, "") + ".jpg"), buf = readFileSync(file);
        const sha = createHash("sha256").update(buf).digest("hex");
        if (have.has(m.id) || have.has(m.name) || have.has(sha)) continue;
        const id = randomBytes(16).toString("hex");
        await rpc("hub_sync_files", { p_files: [{ id, name: m.name, contentType: "image/jpeg", size: buf.length }] });
        const r = await fetch(`${URL_}/storage/v1/object/hub-files/${cid}/${id}`, { method: "POST",
          headers: { apikey: KEY, "x-hub-sync-token": TOKEN, "content-type": "image/jpeg", "x-upsert": "false" }, body: buf });
        if (!r.ok) throw new Error(`upload failed for ${m.name}: ${r.status} ${(await r.text()).slice(0, 200)}`);
        await rpc("hub_mark_stored", { p_ids: [id] });
        fresh.push({ f: `/_blob/${id}`, id: m.id, name: m.name, url: m.url, sha, size: statSync(file).size });
        have.add(m.id);
      }
      if (!fresh.length) break;
      const all = thumbs.concat(fresh).sort((a, b) => String(a.name).localeCompare(String(b.name)));
      const out = data ? { ...data, thumbs: all, count: Math.max(+data.count || 0, d.count), latestModified: d.latestModified || data.latestModified, autoAt: now }
        : { date: d.date, building: d.building, count: d.count, folder: d.folder, folderId: d.folderId, folderUrl: d.folderUrl, jobUrl: d.jobUrl,
            source: d.folderUrl, rawName: d.folder.split("/").pop(), thumbs: all, latestModified: d.latestModified,
            ...(d.dateFrom === "file names" ? { dateFrom: "file names" } : {}), autoAt: now, createdAt: now, updatedAt: now };
      try {
        await rpc("hub_sync_write", { p_path: d.path, p_op: "set", p_data: out, p_base: base });
        added += fresh.length; const k = `${d.project}|${d.building || "—"}`; report[k] = (report[k] || 0) + fresh.length;
        console.log(`${base === -1 ? "CREATED" : "UPDATED"} ${d.path} +${fresh.length}`);
        break;
      } catch (e) { if (attempt === 2) { console.log(`FAILED ${d.path}: ${e.message}`); failed += fresh.length; } }
    }
  }
  writeFileSync(join(W, "applied.json"), JSON.stringify({ at: now, added, failed, noFile, report }, null, 1));
  console.log(JSON.stringify(report, null, 1));
  console.log(`apply: ${added} photo(s) added, ${noFile} not downloaded yet, ${failed} failed`);
  if (failed) process.exitCode = 2;
}

// Run only when started as a script: scripts/photos-copy.mjs imports JOBS / groupDays from here.
const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
const [mode, a, b] = isMain ? process.argv.slice(2) : [];
if (!isMain) { /* imported */ }
else if (mode === "audit" && a && b) { if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); } await audit(a, b); }
else if (mode === "apply" && a) { if (!URL_ || !KEY) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY"); process.exit(1); } await apply(a); }
else {
  console.error("usage: node scripts/dropbox-photo-audit.mjs audit <listing.json> <workdir> | apply <workdir>"); process.exit(1);
}
