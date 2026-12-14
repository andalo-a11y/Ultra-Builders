// scripts/photos-copy.mjs (owner OK 2026-12-14): Dropbox → site photo copy job and website photos → Dropbox.
// Local fakes only (a stand-in Dropbox and a stand-in Hub in memory): no network, no credential, nothing live.
//   node --no-warnings scripts/photos-copy.test.mjs
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { run, planDays, mergeDay, dayTodo, removedOf, dropboxHash, viewId, previewId, parseArgs, encodeCopies, VIEW, PREVIEW } from "./photos-copy.mjs";

let checks = 0;
const ok = (v, msg) => { assert.ok(v, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };
const quiet = () => {};
const sha = (b) => createHash("sha256").update(b).digest("hex");

// ---- EXIF reading (enough to find the GPS pointer, tag 0x8825, in IFD0) ----
function exifOf(jpg) {
  for (let i = 2; i < jpg.length - 4;) {
    if (jpg[i] !== 0xff) return null;
    const m = jpg[i + 1], len = jpg.readUInt16BE(i + 2);
    if (m === 0xe1 && jpg.subarray(i + 4, i + 10).toString("latin1") === "Exif\0\0") return jpg.subarray(i + 10, i + 2 + len);
    if (m === 0xda) return null;
    i += 2 + len;
  }
  return null;
}
function hasGps(jpg) {
  const t = exifOf(jpg); if (!t) return false;
  const le = t.toString("latin1", 0, 2) === "II", u16 = (o) => (le ? t.readUInt16LE(o) : t.readUInt16BE(o)), u32 = (o) => (le ? t.readUInt32LE(o) : t.readUInt32BE(o));
  const ifd = u32(4), n = u16(ifd);
  for (let k = 0; k < n; k++) if (u16(ifd + 2 + k * 12) === 0x8825) return u16(u32(ifd + 2 + k * 12 + 8)) > 0;   // GPS IFD with entries
  return false;
}
const gpsPhoto = (w = 3000, h = 2000, color = "#7a9") => sharp({ create: { width: w, height: h, channels: 3, background: color } }).jpeg()
  .withExif({ IFD0: { Make: "TestCam", Model: "X1", DateTime: "2026:12:07 09:07:03" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "37/1 56/1 0/1", GPSLongitudeRef: "W", GPSLongitude: "107/1 48/1 0/1" } }).toBuffer();

// ---- the stand-in Dropbox (HTTP API shapes) ----
const ROOT = "/Jobsite Progress Photos Hub/";
class FakeDropbox {
  constructor() { this.entries = []; this.bytes = new Map(); this.downloads = []; this.uploads = []; this.n = 0; }
  folder(rel) { const parts = rel.split("/"); for (let i = 1; i <= parts.length; i++) { const p = ROOT + parts.slice(0, i).join("/"); if (!this.entries.some((e) => e.path_display === p)) this.entries.push({ ".tag": "folder", name: parts[i - 1], path_display: p, id: "id:F" + (++this.n) }); } }
  file(rel, buf) {
    this.folder(rel.split("/").slice(0, -1).join("/"));
    const id = "id:P" + (++this.n), e = { ".tag": "file", name: rel.split("/").pop(), path_display: ROOT + rel, id, size: buf.length, server_modified: "2026-12-07T16:00:00Z", content_hash: dropboxHash(buf) };
    this.entries.push(e); this.bytes.set(id, buf); return e;
  }
  hide(id) { this.entries = this.entries.filter((e) => e.id !== id); }   // as if someone removed it in Dropbox (our code never does)
  async list() { return this.entries.map((e) => ({ ...e })); }
  async download(id) { this.downloads.push(id); const b = this.bytes.get(id); if (!b) throw new Error("not found"); return b; }
  async upload(path, buf) {
    const rel = path.replace(/^ns:\d+\//, ""), have = this.entries.find((e) => e[".tag"] === "file" && e.path_display.toLowerCase() === (ROOT + rel).toLowerCase());
    if (have) return have.content_hash === dropboxHash(buf) ? { status: "ok", meta: { ...have } } : { status: "conflict" };
    const e = this.file(rel, buf); this.uploads.push(e.path_display); return { status: "ok", meta: { ...e } };
  }
  async metadata(path) { const rel = path.replace(/^ns:\d+\//, ""); const e = this.entries.find((x) => x.path_display.toLowerCase() === (ROOT + rel).toLowerCase()); return e ? { ...e } : null; }
}
// ---- the stand-in Hub (sync-key RPCs + storage, version-checked) ----
const CID = "11111111-1111-1111-1111-111111111111";
class FakeHub {
  constructor() { this.docs = new Map(); this.files = new Map(); this.store = new Map(); this.writes = []; this.failWrite = null; this.conflictOnce = new Set(); }
  seed(path, data) { this.docs.set(path, { version: 0, data: structuredClone(data) }); }
  async whoami() { return CID; }
  async get(paths) { return paths.map((p) => (this.docs.has(p) ? { path: p, version: this.docs.get(p).version, data: structuredClone(this.docs.get(p).data) } : { path: p, version: -1, data: null })); }
  async photoPaths(projects) { if (this.noIndex) return []; return [...this.docs.keys()].filter((p) => projects.some((id) => p.startsWith(`projects/${id}/photos/`))); }
  async write(path, data, base) {
    if (this.failWrite && this.failWrite(path)) { this.failWrite = null; throw new Error("connection lost"); }
    const cur = this.docs.get(path);
    if (this.conflictOnce.has(path)) { this.conflictOnce.delete(path); cur.data = { ...cur.data, note: "someone else" }; cur.version++; }
    if ((cur ? cur.version : -1) !== base) { const e = new Error("40001 conflict"); e.conflict = true; throw e; }
    this.docs.set(path, { version: (cur ? cur.version : 0) + 1, data: structuredClone(data) }); this.writes.push(path);
    return (cur ? cur.version : 0) + 1;
  }
  async registerFiles(fs) { for (const f of fs) { const o = this.files.get(f.id); this.files.set(f.id, { ...(o || { stored: false, money: true }), name: f.name, type: f.contentType, size: f.size }); } }
  async upload(id, buf) { if (!this.files.has(id)) throw new Error("upload policy: unknown file"); if (!this.store.has(id)) this.store.set(id, buf); }
  async markStored(ids) { for (const id of ids) if (this.files.has(id)) this.files.get(id).stored = true; }
  async thumbAdd(photo, thumb, size) { const p = this.files.get(photo); if (!p || !p.stored) throw new Error("no such photo"); this.files.set(thumb, { name: photo + ".thumb.jpg", type: "image/jpeg", size, stored: false, money: p.money }); }
  async download(id) { const b = this.store.get(id); if (!b) throw new Error("download 404"); return b; }
}
const P = "103-granite-ridge";
function world() {
  const dbx = new FakeDropbox(), hub = new FakeHub();
  hub.seed(`projects/${P}`, { name: "103 Granite Ridge" });
  hub.seed("projects/545-w-columbia", { name: "545 W Columbia" });
  return { dbx, hub };
}
const docsOf = (hub, pid = P) => [...hub.docs].filter(([p]) => p.startsWith(`projects/${pid}/photos/`));
const thumbsOf = (hub, path) => hub.docs.get(path).data.thumbs;
let clock = 0;
const now = () => new Date(Date.UTC(2026, 11, 14, 3, 0, clock++)).toISOString();
const env = (w, extra = {}) => ({ dbx: w.dbx, hub: w.hub, log: quiet, now, heic: false, ...extra });

// ---------- 1. both copies lose GPS / camera data; sizes as decided ----------
{
  const w = world(), raw = await gpsPhoto();
  ok(hasGps(raw), "the test photo really carries GPS");
  const f = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/IMG_0001.jpg", raw);
  const r = await run({ apply: true }, env(w));
  eq(r.copied, 1, "one photo copied");
  const vid = viewId(CID, f.id), tid = previewId(vid), view = w.hub.store.get(vid), prev = w.hub.store.get(tid);
  ok(view && prev, "viewing copy and preview stored");
  ok(!hasGps(view) && !exifOf(view), "viewing copy: no EXIF/GPS");
  ok(!hasGps(prev) && !exifOf(prev), "preview: no EXIF/GPS");
  ok(!view.includes(Buffer.from("TestCam")) && !prev.includes(Buffer.from("TestCam")), "camera make gone from both");
  const mv = await sharp(view).metadata(), mp = await sharp(prev).metadata();
  eq([Math.max(mv.width, mv.height), mv.format, mv.exif], [VIEW.px, "jpeg", undefined], "viewing copy 2,400 px JPEG, no exif");
  eq([Math.max(mp.width, mp.height), mp.format, mp.exif], [PREVIEW.px, "jpeg", undefined], "preview 640 px JPEG, no exif");
  eq(w.hub.files.get(tid).name, `${vid}.thumb.jpg`, "preview registered as the 0031 preview of the viewing copy");
  ok(w.hub.files.get(vid).stored && w.hub.files.get(tid).stored, "both marked stored");
  const [path] = docsOf(w.hub)[0], t = thumbsOf(w.hub, path)[0];
  eq(path, `projects/${P}/photos/ph_20261207`, "day record path as the audit names it");
  eq([t.f, t.pv, t.id, t.name], [`/_blob/${vid}`, tid, f.id, "IMG_0001.jpg"], "record entry: viewing copy, preview id, Dropbox id as the key");
  ok(t.copied && w.hub.docs.get(path).data.copy && w.hub.docs.get(path).data.copy.left === 0, "day marked copied, nothing left");
  // a website photo that skipped the browser's stripping still reaches Dropbox without GPS
  w.hub.seed(`projects/${P}/photos/web_20261208`, { date: "2026-12-08", source: "web", building: "", count: 1, thumbs: [{ f: "/_blob/" + "a".repeat(32), name: "phone.jpg", by: "Sam Smith (Sam's Electric)" }] });
  await w.hub.registerFiles([{ id: "a".repeat(32), name: "phone.jpg", contentType: "image/jpeg", size: raw.length }]); await w.hub.upload("a".repeat(32), raw);
  const r2 = await run({ apply: true, toDropbox: true }, env(w));
  eq(r2.copied, 1, "one website photo added to Dropbox");
  const up = w.dbx.entries.find((e) => e.name.startsWith("web_"));
  eq(up.path_display, ROOT + "103 Granite Ridge/December 2026/12 - 08 - 26/web_20261208_Sam-Smith-Sams-Electric_1.jpg", "named web_<date>_<uploader>_<n>.jpg in the day folder");
  ok(!hasGps(w.dbx.bytes.get(up.id)) && !exifOf(w.dbx.bytes.get(up.id)), "copy in Dropbox: no EXIF/GPS");
}

// ---------- 2. nothing copied twice; an evening-update thumb is upgraded, not duplicated ----------
{
  const w = world(), raw = await gpsPhoto(1200, 900);
  const a = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/A.jpg", raw), b = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/B.jpg", raw);
  const old = "/_blob/" + "c".repeat(32), path = `projects/${P}/photos/ph_20261207`;
  w.hub.seed(path, { date: "2026-12-07", count: 2, folder: ROOT + "103 Granite Ridge/December 2026/12 - 07 - 26", thumbs: [{ f: old, id: a.id, name: "A.jpg", url: "https://www.dropbox.com/preview/x" }] });
  const r1 = await run({ apply: true }, env(w));
  eq(r1.copied, 2, "both copied");
  const th = thumbsOf(w.hub, path);
  eq(th.length, 2, "the existing entry was upgraded, not added again");
  eq([th[0].name, th[0].f0, th[0].f], ["A.jpg", old, `/_blob/${viewId(CID, a.id)}`], "old small picture kept as f0, f is the viewing copy");
  const files = w.hub.files.size, writes = w.hub.writes.length, dl = w.dbx.downloads.length;
  const r2 = await run({ apply: true }, env(w));
  eq([r2.copied, r2.wouldCopy, w.hub.files.size, w.hub.writes.length, w.dbx.downloads.length], [0, 0, files, writes, dl], "second run: nothing copied, downloaded or written");
  // the same Dropbox file already on another day's record is not copied onto a second day
  w.dbx.file("103 Granite Ridge/December 2026/12 - 09 - 26/C.jpg", raw);
  const c2 = w.dbx.entries.find((e) => e.name === "C.jpg");
  w.hub.seed(`projects/${P}/photos/ph_20261201`, { date: "2026-12-01", folder: ROOT + "103 Granite Ridge/December 2026/12 - 01 - 26", thumbs: [{ f: old, id: c2.id, name: "C.jpg", copied: "x" }] });
  const r3 = await run({ apply: true }, env(w));
  eq([r3.copied, r3.skipped["already on another day's record"]], [0, 1], "a photo on another day's record is not copied twice");
  // and the pure merge never duplicates
  const d = { imgs: [{}], vids: [], latest: "" }, c = { f: "/_blob/" + "d".repeat(32), id: "id:Z", name: "Z.jpg", copied: "t" };
  eq(mergeDay(mergeDay(null, { ...d, display: "x", date: "2026-12-01" }, [c], { now: "t", left: 0 }), d, [c], { now: "t", left: 0 }).thumbs.length, 1, "mergeDay twice → one entry");
}

// ---------- 3. unmapped and inactive folders skipped; project not in the Hub skipped ----------
{
  const w = world(), raw = await gpsPhoto(800, 600);
  w.dbx.file("1145 Elk Run/December 2026/12 - 07 - 26/x.jpg", raw);
  w.dbx.file("0-INACTIVE PROJECTS/Old Job/December 2026/12 - 07 - 26/y.jpg", raw);
  w.dbx.file("811 Butcher Creek/December 2026/12 - 07 - 26/z.jpg", raw);   // mapped, but no Hub project yet
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/ok.jpg", raw);
  const r = await run({ apply: true }, env(w));
  eq(r.copied, 1, "only the mapped, live job's photo copied");
  ok(r.unmapped.includes("1145 Elk Run") && r.unmapped.includes("0-INACTIVE PROJECTS"), "unmapped / inactive listed as skipped");
  eq(r.noProject, ["811-butcher-creek"], "mapped job without a Hub project skipped");
  ok(![...w.hub.docs.keys()].some((p) => /elk|inactive|811/i.test(p)), "no records for skipped folders");
  eq(w.dbx.downloads.length, 1, "skipped folders never downloaded");
  // --project limits the run
  const w2 = world();
  w2.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/a.jpg", raw); w2.dbx.file("545 W Columbia/December 2026/12 - 07 - 26/b.jpg", raw);
  const r2 = await run({ apply: true, project: "545-w-columbia" }, env(w2));
  eq([r2.copied, docsOf(w2.hub).length, docsOf(w2.hub, "545-w-columbia").length], [1, 0, 1], "--project copies only that project");
}

// ---------- 4. videos (and unreadable HEIC) skipped with a counted reason ----------
{
  const w = world(), raw = await gpsPhoto(800, 600);
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/clip.MOV", Buffer.from("not really a video"));
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/walk.mp4", Buffer.from("nor this"));
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/IMG_1.HEIC", Buffer.from("heic bytes"));
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/IMG_2.jpg", raw);
  const r = await run({ apply: true }, env(w));
  eq(r.copied, 1, "only the JPEG copied");
  eq(r.skipped["videos (stay in Dropbox)"], 2, "two videos counted, not copied");
  eq(Object.entries(r.skipped).find(([k]) => /HEIC/.test(k))[1], 1, "HEIC counted with its reason");
  ok(w.dbx.downloads.every((id) => w.dbx.entries.find((e) => e.id === id).name === "IMG_2.jpg"), "videos and HEIC never downloaded");
  const day = w.hub.docs.get(`projects/${P}/photos/ph_20261207`).data;
  eq([day.count, day.copy.videos, day.copy.left, day.thumbs.length], [4, 2, 1, 1], "count keeps the folder's 4 files; 2 videos and 1 HEIC left in Dropbox");
}

// ---------- 5 + 6. a photo removed from Dropbox → one review item; nothing deleted anywhere ----------
{
  const w = world(), raw = await gpsPhoto(800, 600);
  const a = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/A.jpg", raw);
  w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/B.jpg", raw);
  await run({ apply: true }, env(w));
  const path = `projects/${P}/photos/ph_20261207`, before = structuredClone(w.hub.docs.get(path).data);
  const dbxBefore = new Map(w.dbx.bytes);
  w.dbx.hide(a.id);
  const dry = await run({}, env(w));
  eq([dry.removed, dry.review], [1, 0], "dry run reports the removed photo, raises nothing");
  const r = await run({ apply: true }, env(w));
  const rp = `projects/${P}/review/remove-dropbox-ph_20261207`, item = w.hub.docs.get(rp)?.data;
  ok(item && item.kind === "remove" && item.status === "open" && !item.proposed, "an open 'remove' review item, with no automatic action");
  ok(/A\.jpg/.test(item.facts[0]) && item.missing[0].id === a.id && /nothing was deleted/.test(item.question), "it names the photo and says nothing was deleted");
  eq(w.hub.docs.get(path).data.thumbs, before.thumbs, "the photo stays on the site");
  eq(r.review, 1, "one review item");
  const v = w.hub.docs.get(rp).version;
  await run({ apply: true }, env(w));
  eq(w.hub.docs.get(rp).version, v, "not raised twice");
  w.hub.docs.get(rp).data.status = "ignored";
  w.dbx.hide(w.dbx.entries.find((e) => e.name === "B.jpg").id);
  await run({ apply: true }, env(w));
  eq([w.hub.docs.get(rp).version, w.hub.docs.get(rp).data.status], [v, "ignored"], "an ignored item is never raised again");
  ok([...dbxBefore].every(([id, b]) => w.dbx.bytes.get(id) === b), "every Dropbox file still there, unchanged");
  ok(!("delete" in w.dbx) && !("remove" in w.dbx) && !("delete" in w.hub), "the job has no delete call to make");
  eq(removedOf("x", { folder: "/elsewhere/x", thumbs: [{ id: "id:gone" }] }, new Set()), [], "only Dropbox day records are checked");
}

// ---------- 7. resume after a stop: cap, Ctrl-C and a lost connection mid-batch ----------
{
  const w = world(), raw = await gpsPhoto(800, 600);
  for (let i = 1; i <= 14; i++) w.dbx.file(`103 Granite Ridge/December 2026/12 - 0${1 + (i % 3)} - 26/P${String(i).padStart(2, "0")}.jpg`, raw);
  const r1 = await run({ apply: true, max: 4 }, env(w));
  eq([r1.copied, r1.stoppedEarly], [4, true], "--max 4 stops after 4 and says so");
  // a stop request (Ctrl-C) after the next 3 photos are downloaded
  const stop = { now: false }, dl0 = w.dbx.downloads.length, realDl = w.dbx.download.bind(w.dbx);
  w.dbx.download = async (id) => { const b = await realDl(id); if (w.dbx.downloads.length - dl0 >= 3) stop.now = true; return b; };
  const r2 = await run({ apply: true, stop }, env(w));
  w.dbx.download = realDl;
  eq([r2.copied, r2.stoppedEarly], [3, true], "Ctrl-C: the current photos are saved, then it stops");
  // the connection drops right after a batch's files were stored, before its record was written
  w.hub.failWrite = () => true;
  await assert.rejects(run({ apply: true }, env(w)), /connection lost/); checks++;
  const stored = w.hub.store.size;
  const r3 = await run({ apply: true }, env(w));
  const all = docsOf(w.hub).flatMap(([p]) => thumbsOf(w.hub, p));
  eq(all.length, 14, "every photo on the site once");
  eq(new Set(all.map((t) => t.id)).size, 14, "no photo twice");
  eq(w.hub.store.size, 28, "28 stored files (viewing copy + preview each): nothing stored twice");
  ok(r3.copied + 7 === 14 && w.hub.store.size >= stored, "the re-run did the rest, reusing what was stored");
  // a version conflict (someone edited the day meanwhile) is merged, not lost
  const w2 = world();
  w2.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/A.jpg", raw);
  await run({ apply: true }, env(w2));
  w2.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/B.jpg", raw);
  w2.hub.conflictOnce.add(`projects/${P}/photos/ph_20261207`);
  await run({ apply: true }, env(w2));
  const d2 = w2.hub.docs.get(`projects/${P}/photos/ph_20261207`).data;
  eq([d2.thumbs.length, d2.note], [2, "someone else"], "conflict: re-read and merged, the other edit kept");
}

// ---------- dry run writes nothing and estimates storage ----------
{
  const w = world(), raw = await gpsPhoto(800, 600);
  for (let i = 0; i < 5; i++) w.dbx.file(`103 Granite Ridge/November 2026/11 - 2${i} - 26/p${i}.jpg`, raw);   // (same name + size in two folders = an exact copy, skipped)
  const docs = JSON.stringify([...w.hub.docs]);
  const r = await run({}, env(w));
  eq([r.mode, r.wouldCopy, r.copied, w.hub.files.size, w.hub.writes.length, w.dbx.downloads.length, JSON.stringify([...w.hub.docs])], ["dry-run", 5, 0, 0, 0, 0, docs], "dry run: counts only, writes and downloads nothing");
  ok(r.estBytes > 0 && r.perProject[P].notCopied === 5 && r.mappedJobs.includes("103 Granite Ridge"), "storage estimate and per-project counts");
  const rd = await run({ toDropbox: true }, env(w));
  eq([rd.mode, w.dbx.uploads.length], ["dry-run", 0], "--to-dropbox is a dry run by default");
}

// ---------- website photos → Dropbox: add-only, never overwrite, never twice, never copied back ----------
{
  const w = world(), raw = await gpsPhoto(900, 700, "#a85"), other = await gpsPhoto(900, 700, "#123");
  const day = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/IMG_9.jpg", other);   // an existing day folder
  const taken = w.dbx.file("103 Granite Ridge/December 2026/12 - 07 - 26/web_20261207_staff_1.jpg", other);   // name already used by a different file
  const ids = ["e".repeat(32), "f".repeat(32)];
  for (const id of ids) { await w.hub.registerFiles([{ id, name: "x.jpg", contentType: "image/jpeg", size: 1 }]); await w.hub.upload(id, raw); }
  w.hub.seed(`projects/${P}/photos/web_20261207`, { date: "2026-12-07", source: "web", building: "", count: 2, thumbs: [{ f: "/_blob/" + ids[0], name: "a.jpg" }, { f: "/_blob/" + ids[1], name: "b.jpg", by: "Ana" }] });
  const r = await run({ apply: true, toDropbox: true }, env(w));
  eq(r.copied, 2, "two website photos added");
  ok(w.dbx.bytes.get(taken.id) === other, "the file already using the name was not overwritten");
  ok(w.dbx.uploads.includes(ROOT + "103 Granite Ridge/December 2026/12 - 07 - 26/web_20261207_staff_2.jpg"), "it moved on to the next free <n>");
  ok(w.dbx.uploads.includes(ROOT + "103 Granite Ridge/December 2026/12 - 07 - 26/web_20261207_Ana_1.jpg"), "uploader in the name");
  const th = thumbsOf(w.hub, `projects/${P}/photos/web_20261207`);
  ok(th.every((t) => /^id:/.test(t.dbx)), "each website photo records its Dropbox id");
  const n = w.dbx.uploads.length;
  const r2 = await run({ apply: true, toDropbox: true }, env(w));
  eq([r2.copied, w.dbx.uploads.length], [0, n], "second run adds nothing");
  const r3 = await run({ apply: true }, env(w));
  const ph = thumbsOf(w.hub, `projects/${P}/photos/ph_20261207`);
  eq([ph.length, ph[0].name, r3.copied], [1, "IMG_9.jpg", 1], "the web_ files are not copied back onto the site");
  ok(day && r3.skipped["website photo already on the site"] >= 2, "counted as already on the site");
  // a website day missing from the change log (written by the old full copy) is still found by its fixed name
  const w3 = world(); w3.hub.noIndex = true;
  for (const id of ids) { await w3.hub.registerFiles([{ id, name: "x.jpg", contentType: "image/jpeg", size: 1 }]); await w3.hub.upload(id, raw); }
  w3.hub.seed(`projects/${P}/photos/web_20261210`, { date: "2026-12-10", source: "web", thumbs: [{ f: "/_blob/" + ids[0], name: "a.jpg", by: "Ana" }] });
  const r5 = await run({ apply: true, toDropbox: true }, env(w3));
  eq([r5.copied, w3.dbx.uploads[0]], [1, ROOT + "103 Granite Ridge/December 2026/12 - 10 - 26/web_20261210_Ana_1.jpg"], "web day found without the change log; new day folder named like the crews'");
  // a website day for a project without a Dropbox job folder is skipped, not guessed
  const w2 = world(); w2.hub.seed("projects/ar54", { name: "AR-54" });
  w2.hub.seed("projects/ar54/photos/web_20261207", { date: "2026-12-07", source: "web", thumbs: [{ f: "/_blob/" + ids[0], name: "a.jpg" }] });
  const r4 = await run({ apply: true, toDropbox: true, project: "ar54" }, env(w2));
  eq([r4.copied, w2.dbx.uploads.length], [0, 0], "no job folder → nothing uploaded");
}

// ---------- mapping and arguments ----------
{
  const e = (rel) => ({ ".tag": "file", name: rel.split("/").pop(), path_display: ROOT + rel, id: "id:" + rel, size: 10 });
  const p = planDays([e("40 Mt Wilson Way/Deck Project/December 2026/12 - 01 - 26/a.jpg"), e("40 Mt Wilson Way/December 2026/12 - 02 - 26/b.jpg"),
    e("225 N Willow/ADU/December 2026/12 - 03 - 26/c.jpg"), { ...e("x"), path_display: "/545 W Columbia/December 2026/12 - 04 - 26/d.jpg", name: "d.jpg" }]);
  eq(p.days.map((d) => [d.project, d.building, d.date]).sort(), [["225-n-willow", "ADU", "2026-12-03"], ["40-mt-wilson-bathroom", null, "2026-12-02"], ["40-mt-wilson-deck", "Deck Project", "2026-12-01"], ["545-w-columbia", null, "2026-12-04"]], "job → project, building and date, also for paths listed below the team folder");
  eq(dayTodo({ imgs: [{ name: "a.jpg", file_id: "id:a" }] }, { thumbs: [{ id: "id:a", copied: "t" }] }, () => false, { heic: true }).todo.length, 0, "copied → nothing to do");
  eq(parseArgs([]), { apply: false, max: 500, project: null, toDropbox: false, report: null }, "dry run by default, cap 500");
  eq(parseArgs(["--apply", "--max", "50", "--project", P]).max, 50, "--max");
  assert.throws(() => parseArgs(["--max", "-1"])); assert.throws(() => parseArgs(["--project", "../x"])); assert.throws(() => parseArgs(["--delete"])); checks += 3;
  eq(dropboxHash(Buffer.alloc(0)), sha(Buffer.alloc(0)), "Dropbox content hash of an empty file");
  const png = await sharp({ create: { width: 50, height: 40, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).png().toBuffer();
  const { data } = await sharp((await encodeCopies(png)).view).raw().toBuffer({ resolveWithObject: true });
  ok(data[0] > 240, "a see-through PNG becomes white, not black");
}

console.log(`ok photos-copy: ${checks} checks`);
