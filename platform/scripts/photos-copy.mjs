// Dropbox → site photo copy job (owner OK 2026-12-14: "Photo copy job: still wanted? - yes"; plan
// docs/adr/plan-photos-copy.md, runbook docs/runbooks/photos-copy.md, DATA-MAP §8ar).
//
// Every jobsite photo in the "Jobsite Progress Photos Hub" Dropbox team folder gets a copy on our own site:
//   - a VIEWING COPY (≈2,400 px long side, JPEG ~82) the Photos tab's viewer opens, and
//   - a PREVIEW (640 px, JPEG ~72) for grids and lists, stored as "<viewing copy id>.thumb.jpg" exactly like the
//     0031 previews (hub_sync_thumb_add), so /_blob/<id>?s=t sends it.
// Both are re-encoded from the pixels only: GPS location, camera data and time stamps are NOT copied (DATA-MAP
// decision 6). Photos only: videos stay in Dropbox (the day's "Open folder" link). Same job-folder → project mapping,
// skip rules and day-folder dates as scripts/dropbox-photo-audit.mjs (04-projects-app/RULES.md "Site photos").
//
// Add-only. Nothing is ever deleted, here or in Dropbox: a photo that was removed from Dropbox stays on the site and
// raises one "remove" review item (Needs Your Call) for that day. A photo is never copied twice: its Dropbox file id
// is kept on the photo record (thumbs[].id, never sent to clients or subs: shares only get f + name) and the stored
// file ids are derived from it, so a stopped run that is started again reuses what it already stored.
//
// The other direction (--to-dropbox): photos added on the website (photos/web_<YYYYMMDD> days) are added to the
// job's Dropbox day folder <Job>/[<Building>/]<Month YYYY>/<MM - DD - YY>/web_<YYYYMMDD>_<uploader>_<n>.jpg, re-encoded
// the same way (no GPS/camera data). Dropbox upload mode "add" with no rename: an existing file is never overwritten;
// a name already taken by another file moves on to the next <n>.
//
//   node scripts/photos-copy.mjs [--dry-run | --apply] [--max 500] [--project <id>] [--to-dropbox] [--report <file>]
//
// --dry-run (default) lists the mapped job folders, counts photos not on the site yet and estimates the storage they
// need; it writes nothing anywhere. --apply copies, in batches, at most --max photos this run (default 500); a stop
// (Ctrl-C, or the machine going away) is safe: run it again and it carries on.
//
// Keys: Dropbox is called with "Authorization: Bearer proxy-injected": in the cloud environment the network proxy puts
// the real Dropbox app key in its place (saved through the secure credential form for api.dropboxapi.com and
// content.dropboxapi.com). The key is never read from a file, the command line or the chat, and never logged. The Hub is
// written with the Hub sync key (x-hub-sync-token, proxy-injected or HUB_SYNC_TOKEN), add-only and version-checked,
// like scripts/hub-thumbs.mjs and scripts/dropbox-photo-audit.mjs.
// Env: SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY (the site's public key); Node needs NODE_USE_ENV_PROXY=1 behind a proxy.
// DROPBOX_API_URL / DROPBOX_CONTENT_URL may point at a local stand-in (127.0.0.1 / localhost only: rehearsal).
import { createHash } from "node:crypto";
import { writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import sharp from "sharp";
import { NS, ROOT, JOBS, IMG, VID, enc, display, isMonth, groupDays } from "./dropbox-photo-audit.mjs";

export const VIEW = { px: 2400, q: 82 }, PREVIEW = { px: 640, q: 72 }, TO_DBX_Q = 90;
export const BATCH = 10;
export const WEB_DAYS = 120;                               // --to-dropbox also looks up photos/web_<date> of the last 120 days                                   // photos per record write
// storage estimate per photo for the dry run (plan: 10,000 photos ≈ 5 GB for viewing copy + preview)
export const EST = { view: 450 * 1024, preview: 45 * 1024 };
export const WEB_NAME = /^web_\d{8}_[^/]*\.jpe?g$/i;      // a website photo this job put into Dropbox
const HEIC = /\.(heic|heif)$/i, BLOB = /^\/_blob\/([0-9a-f]{32})$/;
const md5 = (s) => createHash("md5").update(s).digest("hex");
const sha256 = (b) => createHash("sha256").update(b).digest("hex");

// ---------- pure helpers (unit-tested in scripts/photos-copy.test.mjs) ----------
// Can this machine's image library read HEIC? (sharp's prebuilt libvips reads AVIF only, not HEVC-coded HEIC)
export function heicReadable() {
  try { return (sharp.format.heif?.input?.fileSuffix || []).some((s) => /\.hei[cf]$/i.test(s)); } catch { return false; }
}
// The stored ids come from the company + Dropbox file id: the same photo always lands on the same ids (never twice).
export const viewId = (cid, dbxId) => md5(`photos-copy:${cid}:${dbxId}`);
export const previewId = (vid) => md5(`${vid}:thumb`);   // same rule as scripts/hub-thumbs.mjs

// viewing copy + preview; pixels only (sharp copies no metadata unless asked): GPS, camera and time stamps are dropped
export async function encodeCopies(buf) {
  const v = await sharp(buf, { failOn: "none" }).rotate()   // keep the phone's orientation, then drop the tag
    .flatten({ background: "#ffffff" })                     // a PNG's see-through parts become white, not black
    .resize(VIEW.px, VIEW.px, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: VIEW.q, mozjpeg: true }).toBuffer({ resolveWithObject: true });
  const preview = await sharp(v.data).resize(PREVIEW.px, PREVIEW.px, { fit: "inside", withoutEnlargement: true })
    .jpeg({ quality: PREVIEW.q, mozjpeg: true }).toBuffer();
  return { view: v.data, w: v.info.width, h: v.info.height, preview };
}
// a website photo going into Dropbox: full size, re-encoded (the browser already strips it; this makes sure)
export const encodeForDropbox = (buf) => sharp(buf, { failOn: "none" }).rotate().flatten({ background: "#ffffff" }).jpeg({ quality: TO_DBX_Q, mozjpeg: true }).toBuffer();

// Dropbox's content_hash: sha256 of the sha256 of each 4 MB block
export function dropboxHash(buf) {
  const parts = [];
  for (let i = 0; i < buf.length; i += 4194304) parts.push(createHash("sha256").update(buf.subarray(i, i + 4194304)).digest());
  return createHash("sha256").update(Buffer.concat(parts)).digest("hex");
}

// The path of an HTTP list_folder entry below the team folder ("545 W Columbia/December 2026/12 - 07 - 26/a.jpg")
export function relOf(e) {
  const p = String(e.path_display || e.path_lower || "");
  return p.startsWith(ROOT) ? p.slice(ROOT.length) : p.replace(/^\/+/, "");
}
// HTTP entries → the connector's shape that groupDays() (dropbox-photo-audit.mjs) reads
export function toAuditEntries(entries) {
  return entries.filter((e) => e && (e[".tag"] === "file" || e[".tag"] === "folder")).map((e) => ({
    object_type: e[".tag"], path: NS + relOf(e), name: e.name, file_id: e.id,
    file: { size: Number(e.size) || 0 }, modified_time: e.server_modified || e.client_modified || "",
  }));
}

// every project a Dropbox job folder maps to
export function mappedProjects() {
  return [...new Set(Object.values(JOBS).flatMap((m) => (typeof m === "function" ? [m(null), m("Deck Project")] : [m])))];
}
// project id → Dropbox job folder (+ building) for the website photos going the other way
export function jobFolderOf(project) {
  for (const [job, map] of Object.entries(JOBS)) {
    if (typeof map === "string" && map === project) return { job, building: null };
    if (typeof map === "function") {
      if (map("Deck Project") === project && map(null) !== project) return { job, building: "Deck Project" };
      if (map(null) === project) return { job, building: null };
    }
  }
  return null;
}
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const monthName = (date) => `${MONTHS[+date.slice(5, 7) - 1]} ${date.slice(0, 4)}`;
export const dayName = (date) => `${date.slice(5, 7)} - ${date.slice(8, 10)} - ${date.slice(2, 4)}`;
export const uploaderSlug = (by) => String(by || "").normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 40) || "staff";

// Group the Dropbox listing into day folders of mapped jobs (exact copies of another day folder skipped, as the audit)
export function planDays(httpEntries, { project } = {}) {
  const audit = toAuditEntries(httpEntries);
  const { days, unmapped } = groupDays(audit);
  const folderIds = new Map(audit.filter((e) => e.object_type === "folder").map((e) => [display(e.path), e.file_id]));
  const sig = (d) => d.files.map((f) => `${f.name}|${f.file?.size}`).sort().join("\n");
  const seen = new Map(), out = [], skipped = [];
  for (const d of [...days].sort((a, b) => a.folder.length - b.folder.length || a.folder.localeCompare(b.folder))) {
    if (project && d.project !== project) continue;
    const s = sig(d);
    if (seen.has(s)) { skipped.push({ folder: display(d.folder), why: `exact copy of ${display(seen.get(s))}` }); continue; }
    seen.set(s, d.folder);
    if (!d.date) { skipped.push({ folder: display(d.folder), why: "no date in the folder name and the photo names disagree" }); continue; }
    const pd = display(d.folder);
    out.push({ ...d, display: pd, folderId: folderIds.get(pd) || null,
      imgs: d.files.filter((f) => IMG.test(f.name)).sort((a, b) => a.name.localeCompare(b.name)),
      vids: d.files.filter((f) => VID.test(f.name)),
      folderUrl: "https://www.dropbox.com/home/" + enc(pd), jobUrl: "https://www.dropbox.com/home/" + enc(ROOT + d.job),
      latest: d.files.map((f) => f.modified_time || "").sort().pop() || "" });
  }
  out.sort((a, b) => b.date.localeCompare(a.date) || a.display.localeCompare(b.display));   // newest days first
  return { days: out, skipped, unmapped: unmapped.sort(), mappedJobs: [...new Set(days.map((d) => d.job))].sort() };
}

// The record path for a day folder: the record already made for that folder, else ph_<date>[_building][_n]
export function dayPath(d, docs) {
  for (const [p, r] of docs) if (r && r.data && r.data.folder === d.display && p.startsWith(`projects/${d.project}/photos/`)) return p;
  const base = `projects/${d.project}/photos/ph_${d.date.replace(/-/g, "")}${d.building ? "_" + d.building.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") : ""}`;
  let path = base;
  for (let n = 2; docs.has(path) && docs.get(path).data && docs.get(path).data.folder !== d.display; n++) path = `${base}_${n}`;
  return path;
}

// Merge freshly copied photos into a day record. Add-only: no entry is ever removed; an entry the evening update or the
// audit already made for the same Dropbox file is upgraded in place (its old small picture kept as f0).
export function mergeDay(data, d, fresh, { now, left }) {
  const thumbs = Array.isArray(data?.thumbs) ? data.thumbs.map((t) => ({ ...t })) : [];
  for (const c of fresh) {
    const i = thumbs.findIndex((t) => t && (t.id === c.id || (!t.id && t.name === c.name)));
    if (i >= 0) { if (thumbs[i].copied) continue; thumbs[i] = { ...thumbs[i], ...(thumbs[i].f && thumbs[i].f !== c.f ? { f0: thumbs[i].f } : {}), ...c }; }
    else thumbs.push(c);
  }
  thumbs.sort((a, b) => String(a.name).localeCompare(String(b.name)));
  const count = Math.max(d.imgs.length + d.vids.length, thumbs.length + d.vids.length);
  const copy = { at: now, left, videos: d.vids.length };
  if (data) return { ...data, thumbs, count: Math.max(+data.count || 0, count), latestModified: d.latest || data.latestModified, copy, autoAt: now };
  return { date: d.date, building: d.building || null, count, folder: d.display, folderId: d.folderId, folderUrl: d.folderUrl, jobUrl: d.jobUrl,
    source: d.folderUrl, rawName: d.display.split("/").pop(), thumbs, latestModified: d.latest, ...(d.dateFrom === "file names" ? { dateFrom: "file names" } : {}),
    copy, autoAt: now, createdAt: now, updatedAt: now };
}

// Which photos of a day still need copying, and which are skipped (with the reason)
// onOtherDay(id): is that Dropbox file already on another day's record?
export function dayTodo(d, data, onOtherDay, { heic }) {
  const thumbs = Array.isArray(data?.thumbs) ? data.thumbs : [];
  const todo = [], skip = { heic: 0, web: 0, elsewhere: 0 };
  let done = 0;
  for (const f of d.imgs) {
    const e = thumbs.find((t) => t && (t.id === f.file_id || (!t.id && t.name === f.name)));
    if (e && e.copied) { done++; continue; }
    if (WEB_NAME.test(f.name)) { skip.web++; continue; }                         // came from the website: already on the site
    if (!e && onOtherDay(f.file_id)) { skip.elsewhere++; continue; }     // already on another day's record
    if (HEIC.test(f.name) && !heic) { skip.heic++; continue; }
    todo.push(f);
  }
  return { todo, done, skip };
}

// Photos on a Dropbox day record whose Dropbox file is gone from the whole listing (moved out or deleted)
export function removedOf(path, data, listedIds) {
  if (!data || typeof data.folder !== "string" || !data.folder.startsWith(ROOT)) return [];
  return (Array.isArray(data.thumbs) ? data.thumbs : []).filter((t) => t && typeof t.id === "string" && /^id:/.test(t.id) && !listedIds.has(t.id))
    .map((t) => ({ id: t.id, name: String(t.name || "photo") }));
}
export function reviewItem(project, docId, data, missing, now, prev) {
  const names = [...new Set([...(prev?.missing || []).map((m) => m.name), ...missing.map((m) => m.name)])].sort();
  const date = String(data.date || "");
  const fmt = date ? new Date(date + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : "";
  const folder = String(data.folder || "");
  return {
    kind: "remove", rank: 3, status: "open",
    title: `Site Photos Removed From Dropbox · ${fmt}${data.building ? " · " + data.building : ""}`,
    question: `${names.length === 1 ? "This photo was" : `These ${names.length} photos were`} removed from Dropbox but ${names.length === 1 ? "is" : "are"} still on the site (nothing was deleted). Keep ${names.length === 1 ? "it" : "them"} on the site?`,
    summary: `${names.length} photo${names.length === 1 ? "" : "s"} of ${fmt} no longer in the Dropbox day folder.`,
    facts: [`Dropbox folder ${folder} no longer has: ${names.join(", ")} (photo copy job, ${now.slice(0, 10)}).`],
    assumptions: ["Someone deleted or moved these in Dropbox on purpose."],
    opinion: [],
    source: data.folderUrl || "", sources: data.folderUrl ? [data.folderUrl] : [],
    detail: `Site photos ${fmt}: the copies on the site were kept. Remove them from the Photos tab by hand if they should go.`,
    missing: [...(prev?.missing || []), ...missing.filter((m) => !(prev?.missing || []).some((x) => x.id === m.id))],
    record: `projects/${project}/photos/${docId}`,
    createdAt: prev?.createdAt || now, updatedAt: now, runId: `photos-copy-${now.slice(0, 10)}`,
  };
}

// ---------- the run ----------
const cap = (n) => (Number.isFinite(n) && n >= 0 ? n : 500);
export async function run(opts, { dbx, hub, log = console.log, now = () => new Date().toISOString(), heic = heicReadable() }) {
  const apply = !!opts.apply, max = cap(opts.max), stop = opts.stop || { now: false };
  const r = { mode: apply ? "apply" : "dry-run", direction: opts.toDropbox ? "to-dropbox" : "from-dropbox", copied: 0, failed: [], skipped: {},
    review: 0, perProject: {}, wouldCopy: 0, estBytes: 0, stoppedEarly: false };
  const cid = await hub.whoami();
  if (!cid) throw new Error("the Hub sync key was not accepted (check the x-hub-sync-token credential)");
  const listing = await dbx.list();
  const plan = planDays(listing, { project: opts.project });
  // from Dropbox: the projects with day folders; to Dropbox: every mapped project (a website photo can be the first of a job)
  const projects = opts.toDropbox ? (opts.project ? [opts.project] : mappedProjects())
    : [...new Set(plan.days.map((d) => d.project).concat(opts.project ? [opts.project] : []))];
  // the Hub's photo records of these projects (+ every path a day folder could use) and the project records
  const paths = new Set(await hub.photoPaths(projects));
  for (const d of plan.days) { const b = `projects/${d.project}/photos/ph_${d.date.replace(/-/g, "")}`; for (const sfx of ["", "_2", "_3"]) paths.add(b + sfx); }
  // website photo days of the last WEB_DAYS days by their fixed name (a day written before the change log began, or
  // by the old full copy, is not in the change log)
  if (opts.toDropbox) for (const p of projects) for (let i = 0; i < WEB_DAYS; i++) paths.add(`projects/${p}/photos/web_${new Date(Date.parse(now()) - i * 864e5).toISOString().slice(0, 10).replace(/-/g, "")}`);
  const docs = new Map();
  for (const x of await hub.get([...paths, ...projects.map((p) => `projects/${p}`)])) if (x.version !== -1) docs.set(x.path, x);
  const live = new Set(projects.filter((p) => docs.has(`projects/${p}`)));
  r.mappedJobs = plan.mappedJobs; r.unmapped = plan.unmapped; r.folderSkips = plan.skipped;
  r.noProject = projects.filter((p) => !live.has(p));
  const add = (k, n = 1) => { r.skipped[k] = (r.skipped[k] || 0) + n; };
  const pp = (p) => (r.perProject[p] ||= { days: 0, photos: 0, notCopied: 0, videos: 0 });
  log(`Dropbox: ${plan.mappedJobs.length} mapped job folder(s): ${plan.mappedJobs.join(", ") || "none"}`);
  if (plan.unmapped.length) log(`skipped (no app project or inactive): ${plan.unmapped.join(", ")}`);
  if (r.noProject.length && !opts.toDropbox) log(`skipped (project not in the Hub yet): ${r.noProject.join(", ")}`);
  if (opts.toDropbox) return toDropbox(opts, { dbx, hub, log, now, plan, docs, live, cid, r, add, apply, max, stop });

  const known = new Map();   // Dropbox file id → record path (to never copy one photo onto two days)
  for (const [p, x] of docs) for (const t of Array.isArray(x.data?.thumbs) ? x.data.thumbs : []) { if (t?.id) known.set(t.id, p); if (t?.dbx) known.set(t.dbx, p); }
  const listedIds = new Set(listing.filter((e) => e && e[".tag"] === "file").map((e) => e.id));
  for (const d of plan.days) {
    if (!live.has(d.project)) { add("project not in the Hub", d.imgs.length); continue; }
    const path = dayPath(d, docs), cur = docs.get(path) || null;
    const { todo, skip } = dayTodo(d, cur?.data, (id) => known.has(id) && known.get(id) !== path, { heic });
    const s = pp(d.project); s.days++; s.photos += d.imgs.length; s.notCopied += todo.length; s.videos += d.vids.length;
    if (skip.heic) add("HEIC (this machine's image library can't read it; stays in Dropbox)", skip.heic);
    if (skip.web) add("website photo already on the site", skip.web);
    if (skip.elsewhere) add("already on another day's record", skip.elsewhere);
    add("videos (stay in Dropbox)", d.vids.length);
    r.wouldCopy += todo.length; r.estBytes += todo.reduce((a, f) => a + Math.min(f.file.size || EST.view, EST.view) + EST.preview, 0);
    if (!apply || !todo.length) continue;
    let leftNow = todo.length + skip.heic;
    for (let i = 0; i < todo.length && !stop.now; i += BATCH) {
      const room = max - r.copied; if (room <= 0) { r.stoppedEarly = true; break; }
      const fresh = [];
      for (const f of todo.slice(i, i + Math.min(BATCH, room))) {
        if (stop.now) break;
        try {
          const enc2 = await encodeCopies(await dbx.download(f.file_id));
          const vid = viewId(cid, f.file_id), tid = previewId(vid);
          await hub.registerFiles([{ id: vid, name: f.name.replace(/\.[^.]+$/, "") + ".jpg", contentType: "image/jpeg", size: enc2.view.length }]);
          await hub.upload(vid, enc2.view, "image/jpeg");
          await hub.markStored([vid]);
          await hub.thumbAdd(vid, tid, enc2.preview.length);
          await hub.upload(tid, enc2.preview, "image/jpeg");
          await hub.markStored([tid]);
          fresh.push({ f: `/_blob/${vid}`, pv: tid, id: f.file_id, name: f.name, url: "https://www.dropbox.com/preview/" + enc(display(f.path)),
            w: enc2.w, h: enc2.h, size: enc2.view.length, sha: sha256(enc2.view), copied: now() });
        } catch (e) { r.failed.push({ name: f.name, folder: d.display, why: String(e.message || e).slice(0, 200) }); }
      }
      if (!fresh.length) continue;
      leftNow -= fresh.length;
      const ver = await writeMerged(hub, path, docs, (data) => mergeDay(data, d, fresh, { now: now(), left: Math.max(leftNow, 0) }));
      r.copied += fresh.length;
      for (const c of fresh) known.set(c.id, path);
      log(`${ver.created ? "CREATED" : "UPDATED"} ${path} +${fresh.length}`);
    }
    if (stop.now) { r.stoppedEarly = true; break; }
  }
  // photos gone from Dropbox: one review item per day, never a delete
  const removed = [];
  for (const [p, x] of docs) {
    const pid = p.split("/")[1];
    if (!p.includes("/photos/") || !live.has(pid) || (opts.project && pid !== opts.project)) continue;
    const gone = removedOf(p, x.data, listedIds);
    if (gone.length) removed.push({ p, pid, x, gone });
  }
  r.removed = removed.reduce((a, x) => a + x.gone.length, 0);
  if (apply) for (const { p, pid, x, gone } of removed) try {
    const docId = p.split("/").pop(), rp = `projects/${pid}/review/remove-dropbox-${docId}`.slice(0, 400);
    const [prev] = await hub.get([rp]);
    if (prev && prev.version !== -1) {
      // asked already: only an open item gets newly missing photos added; a closed or ignored one is never raised again
      if (prev.data?.status !== "open" || gone.every((g) => (prev.data.missing || []).some((m) => m.id === g.id))) continue;
      await hub.write(rp, reviewItem(pid, docId, x.data, gone, now(), prev.data), prev.version);
    } else await hub.write(rp, reviewItem(pid, docId, x.data, gone, now(), null), -1);
    r.review++;
  } catch (e) { r.failed.push({ name: "review item", folder: p, why: String(e.message || e).slice(0, 200) }); }
  log(summary(r));
  return r;
}

// version-checked write of one record: re-read and merge again if someone changed it meanwhile
async function writeMerged(hub, path, docs, merge) {
  for (let attempt = 1; ; attempt++) {
    const [cur] = await hub.get([path]);
    const base = cur && cur.version !== -1 ? cur.version : -1, data = base === -1 ? null : cur.data;
    const out = merge(data);
    try {
      const v = await hub.write(path, out, base);
      docs.set(path, { path, version: typeof v === "number" ? v : base + 1, data: out });
      return { created: base === -1 };
    } catch (e) { if (attempt >= 3 || !e.conflict) throw e; }
  }
}

// ---------- website photos → Dropbox day folder (add-only) ----------
async function toDropbox(opts, { dbx, hub, log, now, plan, docs, live, cid, r, add, apply, max, stop }) {
  const listing = plan.days;   // existing day folders of mapped jobs
  const webDays = [...docs].filter(([p, x]) => /^projects\/[^/]+\/photos\/[^/]+$/.test(p) && (x.data?.source === "web" || /\/photos\/web_\d{8}$/.test(p)) && live.has(p.split("/")[1]));
  const pending = [];
  for (const [p, x] of webDays) {
    const pid = p.split("/")[1], date = String(x.data?.date || "");
    if (opts.project && pid !== opts.project) continue;
    const jf = jobFolderOf(pid);
    if (!jf) { add("project has no Dropbox job folder"); continue; }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) { add("website day without a date"); continue; }
    for (const t of Array.isArray(x.data.thumbs) ? x.data.thumbs : []) {
      if (!t || t.dbx || (typeof t.id === "string" && /^id:/.test(t.id)) || !BLOB.test(t.f || "")) continue;
      pending.push({ p, pid, date, building: x.data.building || jf.building || null, jf, t });
    }
  }
  // the folder each goes to: an existing day folder for that project + date (+ building), else a new one
  const target = (w) => {
    const same = listing.filter((d) => d.project === w.pid && d.date === w.date && (!w.building || d.building === w.building) && d.dayName);
    if (same.length) return same.sort((a, b) => (a.building ? 1 : 0) - (b.building ? 1 : 0) || a.display.localeCompare(b.display))[0].folder.slice(NS.length);
    const base = w.jf.job + (w.building ? "/" + w.building : "");
    const months = listing.filter((d) => d.job === w.jf.job && (d.building || null) === (w.building || null) && d.date.slice(0, 7) === w.date.slice(0, 7))
      .map((d) => d.folder.slice(NS.length).split("/")).map((parts) => parts.find(isMonth)).filter(Boolean);
    return `${base}/${months[0] || monthName(w.date)}/${dayName(w.date)}`;
  };
  r.wouldCopy = pending.length;
  for (const w of pending) { w.folder = target(w); const s = (r.perProject[w.pid] ||= { photos: 0, folders: [] }); s.photos++; if (!s.folders.includes(w.folder)) s.folders.push(w.folder); }
  if (!apply) { log(summary(r)); return r; }
  const counters = new Map();   // folder → next <n> to try
  for (const w of pending) {
    if (stop.now) { r.stoppedEarly = true; break; }
    if (r.copied >= max) { r.stoppedEarly = true; break; }
    try {
      const id = BLOB.exec(w.t.f)[1];
      const jpg = await encodeForDropbox(await hub.download(id));
      const h = dropboxHash(jpg), who = uploaderSlug(w.t.by), stamp = w.date.replace(/-/g, "");
      const key = `${w.folder}|${stamp}|${who}`;
      let n = counters.get(key) || 1, meta = null;
      for (let tries = 0; tries < 200 && !meta; tries++, n++) {
        const path = `${NS.slice(0, -1)}${w.folder}/web_${stamp}_${who}_${n}.jpg`;   // ns:<team folder>/<Job>/…
        const up = await dbx.upload(path, jpg);
        if (up.status === "ok") meta = up.meta;
        else if (up.status === "conflict") { const m = await dbx.metadata(path); if (m && m.content_hash === h) meta = m; }   // the same picture already there
        else throw new Error(`Dropbox upload failed: ${up.status}`);
      }
      counters.set(key, n);
      if (!meta) throw new Error("no free file name");
      await writeMerged(hub, w.p, docs, (data) => {
        if (!data) throw new Error("the website photo day was removed meanwhile");
        const thumbs = (Array.isArray(data?.thumbs) ? data.thumbs : []).map((t) => (t && t.f === w.t.f && !t.dbx ? { ...t, dbx: meta.id, dbxAt: now() } : t));
        return { ...data, thumbs };
      });
      r.copied++;
      log(`ADDED to Dropbox: ${meta.path_display || meta.name || w.folder}`);
    } catch (e) { r.failed.push({ name: w.t.name, folder: w.folder, why: String(e.message || e).slice(0, 200) }); }
  }
  log(summary(r));
  return r;
}

export function summary(r) {
  const gb = (b) => (b / 1073741824).toFixed(2);
  const lines = [];
  if (r.direction === "to-dropbox") {
    lines.push(`${r.mode}: website photos ${r.mode === "apply" ? `added to Dropbox ${r.copied}` : `waiting for Dropbox ${r.wouldCopy}`}`);
    for (const [p, s] of Object.entries(r.perProject)) lines.push(`  ${p}: ${s.photos} photo(s) → ${s.folders.slice(0, 3).join("; ")}${s.folders.length > 3 ? " …" : ""}`);
  } else {
    lines.push(`${r.mode}: photos not on the site yet ${r.wouldCopy} (≈ ${gb(r.estBytes)} GB for viewing copies + previews)${r.mode === "apply" ? `; copied this run ${r.copied}` : ""}`);
    for (const [p, s] of Object.entries(r.perProject)) lines.push(`  ${p}: ${s.days} day folder(s), ${s.photos} photo(s), ${s.notCopied} not copied yet, ${s.videos} video(s) stay in Dropbox`);
    if (r.removed) lines.push(`removed from Dropbox but kept on the site: ${r.removed} photo(s)${r.mode === "apply" ? `; review items raised/updated: ${r.review}` : " (a run with --apply raises a review item per day)"}`);
  }
  for (const [k, n] of Object.entries(r.skipped)) if (n) lines.push(`skipped: ${n} — ${k}`);
  if (r.failed.length) lines.push(`failed: ${r.failed.length} (first: ${r.failed[0].folder} / ${r.failed[0].name}: ${r.failed[0].why})`);
  if (r.stoppedEarly) lines.push("stopped before the end (cap or stop): run again to carry on");
  return lines.join("\n");
}

// ---------- real clients (network) ----------
const PROXY_KEY = "Bearer proxy-injected";   // the network proxy swaps in the real Dropbox app key; never a real key here
function localOr(def, v) {
  if (!v) return def;
  const u = new URL(v);
  if (!["127.0.0.1", "localhost"].includes(u.hostname)) throw new Error("DROPBOX_API_URL / DROPBOX_CONTENT_URL may only point at a local stand-in");
  return v.replace(/\/$/, "");
}
// Dropbox-API-Arg must be ASCII: other characters as \uXXXX
const argHeader = (o) => JSON.stringify(o).replace(/[\u007f-￿]/g, (c) => "\\u" + c.charCodeAt(0).toString(16).padStart(4, "0"));
export function dropboxClient({ root = "ns:13387093169", api, content } = {}) {
  const API = localOr("https://api.dropboxapi.com", api), CONTENT = localOr("https://content.dropboxapi.com", content);
  async function call(url, init) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(url, init);
      if (res.status === 429 || res.status >= 500) {
        if (attempt >= 5) throw new Error(`Dropbox ${res.status}`);
        await new Promise((ok) => setTimeout(ok, 1000 * (Number(res.headers.get("retry-after")) || attempt * 2)));
        continue;
      }
      return res;
    }
  }
  const rpc = async (name, body) => {
    const res = await call(`${API}/2/${name}`, { method: "POST", headers: { authorization: PROXY_KEY, "content-type": "application/json" }, body: JSON.stringify(body) });
    const t = await res.text();
    if (res.status === 401) throw new Error("Dropbox refused the key (401): save the Dropbox app key through the credential form (runbook photos-copy.md)");
    if (!res.ok) { const e = new Error(`Dropbox ${name} ${res.status}: ${t.slice(0, 200)}`); e.status = res.status; e.body = t; throw e; }
    return JSON.parse(t);
  };
  return {
    async list() {
      const out = [];
      let page = await rpc("files/list_folder", { path: root, recursive: true, limit: 2000, include_deleted: false });
      for (;;) { out.push(...page.entries); if (!page.has_more) break; page = await rpc("files/list_folder/continue", { cursor: page.cursor }); }
      return out;
    },
    async download(id) {
      const res = await call(`${CONTENT}/2/files/download`, { method: "POST", headers: { authorization: PROXY_KEY, "dropbox-api-arg": argHeader({ path: id }) } });
      if (!res.ok) throw new Error(`Dropbox download ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
    // add only: never overwrite, never rename; a taken name comes back as "conflict"
    async upload(path, buf) {
      const res = await call(`${CONTENT}/2/files/upload`, { method: "POST",
        headers: { authorization: PROXY_KEY, "content-type": "application/octet-stream", "dropbox-api-arg": argHeader({ path, mode: "add", autorename: false, mute: true, strict_conflict: false }) }, body: buf });
      const t = await res.text();
      if (res.ok) return { status: "ok", meta: JSON.parse(t) };
      if (res.status === 409 && /conflict/.test(t)) return { status: "conflict" };
      return { status: `${res.status} ${t.slice(0, 160)}` };
    },
    async metadata(path) {
      try { return await rpc("files/get_metadata", { path }); } catch (e) { if (e.status === 409) return null; throw e; }
    },
  };
}
export function hubClient({ url, key, token }) {
  const URL_ = url.replace(/\/$/, ""), headers = { apikey: key, "content-type": "application/json", "x-hub-sync-token": token };
  let cid = null;
  async function rpc(name, body) {
    for (let attempt = 1; ; attempt++) {
      const res = await fetch(`${URL_}/rest/v1/rpc/${name}`, { method: "POST", headers, body: JSON.stringify(body) });
      const text = await res.text();
      if (res.ok) return text ? JSON.parse(text) : null;
      const e = new Error(`${name} failed (${res.status}): ${text.slice(0, 300)}`); e.status = res.status;
      if (/40001|conflict/i.test(text)) e.conflict = true;
      if (attempt >= 3 || res.status < 500 || res.status === 504) throw e;
      await new Promise((ok) => setTimeout(ok, 1000 * attempt));
    }
  }
  return {
    async whoami() { return (cid = await rpc("hub_sync_whoami", {})); },
    async get(paths) { const out = []; for (let i = 0; i < paths.length; i += 400) out.push(...(await rpc("hub_sync_get", { p_paths: paths.slice(i, i + 400) }))); return out; },
    // photo record paths of these projects: the two-way sync's list + the change log after it (like the audit)
    async photoPaths(projects) {
      const st = (await rpc("hub_sync_get", { p_paths: ["ops/hubsync"] }))[0];
      const all = new Set(Object.keys((st && st.data && st.data.h) || {}));
      for (let seq = Number(st?.data?.seq) || 0; ;) {
        const rows = await rpc("hub_sync_changes", { p_after: seq, p_limit: 1000 });
        if (!rows.length) break;
        for (const c of rows) if (c.op !== "delete") all.add(c.path);
        seq = rows[rows.length - 1].seq;
      }
      return [...all].filter((p) => projects.some((id) => p.startsWith(`projects/${id}/photos/`)));
    },
    write: (path, data, base) => rpc("hub_sync_write", { p_path: path, p_op: "set", p_data: data, p_base: base }),
    registerFiles: (files) => rpc("hub_sync_files", { p_files: files }),
    markStored: (ids) => rpc("hub_mark_stored", { p_ids: ids }),
    thumbAdd: (photo, thumb, size) => rpc("hub_sync_thumb_add", { p_photo: photo, p_thumb: thumb, p_size: size }),
    async upload(id, buf, type) {
      const res = await fetch(`${URL_}/storage/v1/object/hub-files/${cid}/${id}`, { method: "POST", headers: { apikey: key, "x-hub-sync-token": token, "content-type": type, "x-upsert": "false" }, body: buf });
      if (res.ok || res.status === 409) return;
      const t = await res.text();
      if (/already exists|Duplicate/i.test(t)) return;   // stored by an earlier, stopped run: the same picture
      throw new Error(`upload ${res.status}`);
    },
    async download(id) {
      const res = await fetch(`${URL_}/storage/v1/object/authenticated/hub-files/${cid}/${id}`, { headers: { apikey: key, "x-hub-sync-token": token } });
      if (!res.ok) throw new Error(`download ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    },
  };
}

export function parseArgs(argv) {
  const o = { apply: false, max: 500, project: null, toDropbox: false, report: null };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--apply") o.apply = true;
    else if (a === "--dry-run") o.apply = false;
    else if (a === "--to-dropbox") o.toDropbox = true;
    else if (a === "--max") o.max = Number(argv[++i]);
    else if (a === "--project") o.project = argv[++i] || null;
    else if (a === "--report") o.report = argv[++i] || null;
    else throw new Error(`unknown option ${a}`);
  }
  if (!Number.isInteger(o.max) || o.max < 0) throw new Error("--max needs a whole number");
  if (o.project !== null && !/^[A-Za-z0-9_.~:@+-]{1,200}$/.test(o.project)) throw new Error("--project needs a project id");
  return o;
}

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  let opts;
  try { opts = parseArgs(process.argv.slice(2)); } catch (e) {
    console.error(`${e.message}\nusage: node scripts/photos-copy.mjs [--dry-run | --apply] [--max 500] [--project <id>] [--to-dropbox] [--report <file>]`); process.exit(1);
  }
  const url = process.env.SUPABASE_URL, key = process.env.SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) { console.error("set SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY (the site's public key)"); process.exit(1); }
  const stop = { now: false };
  for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { if (stop.now) process.exit(130); stop.now = true; console.error("stopping after the current photo (press again to stop at once; a re-run carries on)"); });
  const r = await run({ ...opts, stop }, {
    dbx: dropboxClient({ api: process.env.DROPBOX_API_URL, content: process.env.DROPBOX_CONTENT_URL }),
    hub: hubClient({ url, key, token: process.env.HUB_SYNC_TOKEN || "proxy-injected" }),
  });
  if (opts.report) writeFileSync(opts.report, JSON.stringify(r, null, 1));
  if (r.failed.length) process.exitCode = 2;
}
